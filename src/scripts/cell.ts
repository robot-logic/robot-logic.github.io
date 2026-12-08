// La célula robotizada de Robot.logic en 3D: brazo, jaula, cinta, cajas, mesa y armario de control.
// La escena no decide nada por sí misma: recibe un estado (cámara, objetivo del brazo, dónde está la caja) y lo dibuja.
import {
  ACESFilmicToneMapping, AmbientLight, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  Fog, Group, MathUtils, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Geometría del brazo, en metros, medida sobre el modelo CAD.
const A2 = { r: 0.33, y: 1.33 };
const L2 = 1.39;
const L3 = Math.hypot(1.42, 0.06);
const PHI3 = Math.atan2(0.06, 1.42);
export const TOOL = 0.83; // de la muñeca a la base del útil de agarre
const FLOOR = -0.097;
const UP = new Vector3(0, 1, 0);
const rad = MathUtils.degToRad;
const deg = MathUtils.radToDeg;

export interface ArmTarget { yaw: number; reach: number; height: number } // grados, metros, metros (punta del útil)
export interface Joints { a1: number; a2: number; a3: number; a5: number; reachable: boolean }

export function solve(t: ArmTarget): Joints {
  let dx = t.reach - A2.r, dz = t.height + TOOL - A2.y;
  let d = Math.hypot(dx, dz);
  const dMax = L2 + L3 - 0.005, dMin = Math.abs(L2 - L3) + 0.25;
  const reachable = d <= dMax && d >= dMin;
  if (!reachable) { const k = MathUtils.clamp(d, dMin, dMax) / d; dx *= k; dz *= k; d = Math.hypot(dx, dz); }
  const alpha = Math.atan2(dz, dx) + Math.acos(MathUtils.clamp((L2 * L2 + d * d - L3 * L3) / (2 * L2 * d), -1, 1));
  const ex = A2.r + L2 * Math.cos(alpha), ey = A2.y + L2 * Math.sin(alpha);
  const beta = Math.atan2(A2.y + dz - ey, A2.r + dx - ex);
  const a2 = Math.PI / 2 - alpha;
  const a3 = PHI3 - a2 - beta;
  return { a1: t.yaw, a2: deg(a2), a3: deg(a3), a5: -deg(a2 + a3), reachable };
}

/** Punta del útil en coordenadas de la escena (y hacia arriba). */
export function toolPoint(t: ArmTarget, out = new Vector3()) {
  const a = rad(t.yaw);
  return out.set(t.reach * Math.cos(a), t.height, -t.reach * Math.sin(a));
}

/** Objetivo del brazo para dejar la punta del útil en un punto de la escena. */
export function targetFor(p: { x: number; y: number; z: number }): ArmTarget {
  return { yaw: deg(Math.atan2(-p.z, p.x)), reach: Math.hypot(p.x, p.z), height: p.y };
}

// Distribución de la célula.
export const LAYOUT = {
  conveyor: { x: 2.25, z0: -2.6, z1: 2.6, top: 0.78, width: 0.95 },
  table: { x: 0.35, z: -2.15, top: 0.62, w: 1.5, d: 0.95 },
  box: { w: 0.92, h: 0.36, d: 0.68 },
};
const B = LAYOUT.box;
export const BOX_ON_CONVEYOR = new Vector3(LAYOUT.conveyor.x, LAYOUT.conveyor.top + B.h, 1.25); // punto superior de la caja
export const BOX_ON_TABLE = new Vector3(LAYOUT.table.x, LAYOUT.table.top + B.h, LAYOUT.table.z);

export type BoxMode = 'conveyor' | 'held' | 'table';
export interface CellState {
  cam: Vector3;
  look: Vector3;
  arm: ArmTarget;
  box: BoxMode;
  open: number; // 0–1: los proyectos aparecen dentro de la caja
  up?: Vector3; // vertical de la cámara (para la vista cenital)
}

const C = {
  night: '#010520', panel: '#0a1638', shell: '#e9e4dc', dark: '#0b0d14', metal: '#8f97a3', cyan: '#19e3ee', mesh: '#9fb3d9',
};

export function createCell(canvas: HTMLCanvasElement, modelUrl: string, onReady: () => void) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  const night = new Color(C.night);
  scene.background = night;
  scene.fog = new Fog(night, 12, 30);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new PerspectiveCamera(34, 1, 0.05, 80);

  const key = new DirectionalLight(0xfff4ea, 2.4);
  key.position.set(-5, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const rim = new DirectionalLight(0x40d8ff, 1.8);
  rim.position.set(5, 4, -7);
  scene.add(key, rim, new AmbientLight(0x6f86c8, 0.4));

  // ---------- Materiales realistas (texturas generadas en el navegador) ----------
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, color = false) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d')!, size);
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = maxAniso;
    if (color) t.colorSpace = SRGBColorSpace;
    return t;
  }
  const rand = (() => { let x = 1234567; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
  // Metal cepillado: vetas horizontales finas.
  const brushed = canvasTex(512, (g, s) => {
    g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const y = rand() * s, l = 40 + rand() * 260, v = 110 + rand() * 60;
      g.strokeStyle = `rgba(${v},${v},${v},${0.25 + rand() * 0.35})`;
      g.lineWidth = 0.6 + rand();
      g.beginPath(); g.moveTo(rand() * s, y); g.lineTo(rand() * s + l, y + (rand() - 0.5) * 1.5); g.stroke();
    }
  });
  // Grano fino para plásticos y lacados.
  const grain = canvasTex(256, (g, s) => {
    const d = g.createImageData(s, s);
    for (let i = 0; i < d.data.length; i += 4) { const v = 120 + rand() * 40; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  });
  // Hormigón pulido: manchas suaves y poros.
  const concrete = canvasTex(1024, (g, s) => {
    g.fillStyle = '#4a4d55'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      const r = 10 + rand() * 90, v = 60 + rand() * 30;
      g.fillStyle = `rgba(${v},${v + 2},${v + 8},0.06)`;
      g.beginPath(); g.arc(rand() * s, rand() * s, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 9000; i++) { const v = rand() < 0.5 ? 30 : 110; g.fillStyle = `rgba(${v},${v},${v},0.25)`; g.fillRect(rand() * s, rand() * s, 1.2, 1.2); }
  }, true);

  const aluminium = new MeshPhysicalMaterial({ color: '#c9ced6', metalness: 1, roughness: 0.38, roughnessMap: brushed, anisotropy: 0.7, envMapIntensity: 1.2 });
  const darkAlu = new MeshPhysicalMaterial({ color: '#3a404b', metalness: 0.9, roughness: 0.42, roughnessMap: brushed, anisotropy: 0.5 });
  const chrome = new MeshPhysicalMaterial({ color: '#d7dbe2', metalness: 1, roughness: 0.16, envMapIntensity: 1.4 });
  const rubber = new MeshStandardMaterial({ color: '#111216', roughness: 0.9, metalness: 0 });
  const powder = new MeshPhysicalMaterial({ color: C.panel, metalness: 0.25, roughness: 0.48, roughnessMap: grain, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const laminate = new MeshPhysicalMaterial({ color: '#d9dbde', metalness: 0, roughness: 0.55, roughnessMap: grain, clearcoat: 0.15, clearcoatRoughness: 0.5 });
  const crateMat = new MeshPhysicalMaterial({ color: '#0f2259', metalness: 0, roughness: 0.42, roughnessMap: grain, clearcoat: 0.3, clearcoatRoughness: 0.35, sheen: 0.2, sheenColor: new Color('#3a5bb0') });
  const crateDark = new MeshStandardMaterial({ color: '#050a1c', roughness: 0.8 });
  const shadowy = <T extends Mesh>(m: T) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const rbox = (w: number, h: number, d: number, r: number, mat: MeshStandardMaterial, x = 0, y = 0, z = 0, parent?: Object3D) => {
    const m = shadowy(new Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)), mat));
    m.position.set(x, y, z);
    parent?.add(m);
    return m;
  };
  const cyl = (r: number, h: number, mat: MeshStandardMaterial, seg = 24) => shadowy(new Mesh(new CylinderGeometry(r, r, h, seg), mat));
  // Pata niveladora: husillo, tuerca y base de goma.
  function foot(parent: Object3D, x: number, z: number, top: number) {
    const rod = cyl(0.009, top - FLOOR - 0.03, chrome, 12); rod.position.set(x, (top + FLOOR + 0.03) / 2, z);
    const nut = cyl(0.016, 0.012, chrome, 6); nut.position.set(x, top - 0.006, z);
    const base = cyl(0.035, 0.022, rubber, 28); base.position.set(x, FLOOR + 0.011, z);
    parent.add(rod, nut, base);
  }

  // ---------- Suelo ----------
  const floorMat = new MeshPhysicalMaterial({ color: '#1a1f2c', map: concrete, roughness: 0.62, roughnessMap: grain, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.55, envMapIntensity: 0.35 });
  concrete.repeat.set(10, 10);
  grain.repeat.set(1, 1);
  const floor = new Mesh(new PlaneGeometry(60, 60), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR;
  floor.receiveShadow = true;
  scene.add(floor);
  // Marca de la zona de trabajo pintada en el suelo, en cian.
  const tapeMat = new MeshStandardMaterial({ color: C.cyan, roughness: 0.7, emissive: new Color(C.cyan), emissiveIntensity: 0.12 });
  const zone = { x0: -1.6, x1: 3.1, z0: -2.95, z1: 2.95, w: 0.06 };
  ([[zone.x0, zone.z0, zone.x1, zone.z0], [zone.x1, zone.z0, zone.x1, zone.z1], [zone.x1, zone.z1, zone.x0, zone.z1], [zone.x0, zone.z1, zone.x0, zone.z0]] as const)
    .forEach(([ax, az, bx, bz]) => {
      const len = Math.hypot(bx - ax, bz - az) + zone.w;
      const tape = new Mesh(new PlaneGeometry(len, zone.w), tapeMat);
      tape.rotation.x = -Math.PI / 2;
      tape.rotation.z = -Math.atan2(bz - az, bx - ax);
      tape.position.set((ax + bx) / 2, FLOOR + 0.001, (az + bz) / 2);
      tape.receiveShadow = true;
      scene.add(tape);
    });

  // ---------- Cinta de rodillos ----------
  const conv = new Group();
  const cv = LAYOUT.conveyor;
  const len = cv.z1 - cv.z0, zc = (cv.z0 + cv.z1) / 2;
  const profileH = 0.13;
  for (const side of [-1, 1]) {
    const x = cv.x + side * (cv.width / 2 + 0.025);
    rbox(0.05, profileH, len, 0.006, aluminium, x, cv.top - 0.045, zc, conv);
    // Ranura del perfil de aluminio.
    rbox(0.004, 0.012, len - 0.01, 0.001, darkAlu, x + side * 0.025, cv.top - 0.045, zc, conv);
    // Guía lateral sobre soportes.
    rbox(0.012, 0.05, len - 0.1, 0.004, darkAlu, x - side * 0.004, cv.top + 0.075, zc, conv);
    for (let z = cv.z0 + 0.3; z < cv.z1; z += 0.8) rbox(0.016, 0.07, 0.03, 0.003, chrome, x, cv.top + 0.03, z, conv);
  }
  // Patas con travesaños.
  for (let z = cv.z0 + 0.25; z <= cv.z1 - 0.2; z += (len - 0.45) / 3) {
    const legTop = cv.top - 0.11;
    for (const side of [-1, 1]) {
      const x = cv.x + side * (cv.width / 2 - 0.01);
      rbox(0.045, legTop - FLOOR - 0.06, 0.045, 0.005, aluminium, x, (legTop + FLOOR + 0.06) / 2, z, conv);
      foot(conv, x, z, FLOOR + 0.065);
    }
    rbox(cv.width - 0.02, 0.04, 0.04, 0.005, aluminium, cv.x, FLOOR + 0.28, z, conv);
  }
  rbox(0.04, 0.04, len - 0.5, 0.005, aluminium, cv.x, FLOOR + 0.28, zc, conv);
  // Rodillos cromados con eje.
  const rollerGeo = new CylinderGeometry(0.03, 0.03, cv.width - 0.02, 32);
  const axleGeo = new CylinderGeometry(0.007, 0.007, cv.width + 0.04, 8);
  for (let z = cv.z0 + 0.05; z < cv.z1; z += 0.09) {
    const r = new Mesh(rollerGeo, chrome);
    r.rotation.z = Math.PI / 2;
    r.position.set(cv.x, cv.top - 0.03, z);
    r.castShadow = r.receiveShadow = true;
    const a = new Mesh(axleGeo, darkAlu);
    a.rotation.z = Math.PI / 2;
    a.position.copy(r.position);
    conv.add(r, a);
  }
  // Motorreductor en un extremo y sensor de presencia con piloto cian.
  const motor = rbox(0.22, 0.2, 0.26, 0.02, darkAlu, cv.x + cv.width / 2 + 0.17, cv.top - 0.16, cv.z1 - 0.25, conv);
  const motorCan = cyl(0.075, 0.24, darkAlu, 32); motorCan.rotation.z = Math.PI / 2; motorCan.position.set(cv.x + cv.width / 2 + 0.38, cv.top - 0.16, cv.z1 - 0.25); conv.add(motorCan);
  void motor;
  const sensor = rbox(0.03, 0.05, 0.03, 0.004, darkAlu, cv.x - cv.width / 2 - 0.05, cv.top + 0.12, 0.55, conv);
  const led = new Mesh(new CylinderGeometry(0.006, 0.006, 0.004, 12), new MeshStandardMaterial({ color: C.cyan, emissive: new Color(C.cyan), emissiveIntensity: 2 }));
  led.rotation.z = Math.PI / 2; led.position.set(sensor.position.x - 0.016, sensor.position.y + 0.01, sensor.position.z); conv.add(led);
  scene.add(conv);

  // ---------- Cajas de plástico apilables ----------
  const labelTex = canvasTex(512, (g, s) => {
    g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#010520'; g.font = '600 92px Outfit Variable, Outfit, sans-serif'; g.textBaseline = 'middle';
    g.fillText('Robot.', 40, s * 0.36);
    const w = g.measureText('Robot.').width;
    g.fillStyle = '#0aa9b3'; g.fillText('logic', 40 + w, s * 0.36);
    g.fillStyle = '#010520';
    for (let i = 0; i < 38; i++) { const bw = 3 + Math.floor(rand() * 9); g.fillRect(40 + i * 11, s * 0.6, bw > 8 ? 6 : 3, s * 0.26); }
  }, true);
  labelTex.wrapS = labelTex.wrapT = 1001; // sin repetición
  const labelMat = new MeshStandardMaterial({ map: labelTex, roughness: 0.6 });
  function crate() {
    const g = new Group();
    const t = 0.022, r = 0.012;
    const hw = B.w / 2, hd = B.d / 2, hh = B.h / 2;
    rbox(B.w - 0.02, t, B.d - 0.02, 0.008, crateMat, 0, -hh + t / 2, 0, g); // fondo
    rbox(B.w, B.h - 0.03, t, r, crateMat, 0, -0.015, hd - t / 2, g);
    rbox(B.w, B.h - 0.03, t, r, crateMat, 0, -0.015, -hd + t / 2, g);
    rbox(t, B.h - 0.03, B.d, r, crateMat, hw - t / 2, -0.015, 0, g);
    rbox(t, B.h - 0.03, B.d, r, crateMat, -hw + t / 2, -0.015, 0, g);
    // Borde superior reforzado.
    rbox(B.w + 0.016, 0.034, 0.036, 0.01, crateMat, 0, hh - 0.017, hd - 0.01, g);
    rbox(B.w + 0.016, 0.034, 0.036, 0.01, crateMat, 0, hh - 0.017, -hd + 0.01, g);
    rbox(0.036, 0.034, B.d + 0.016, 0.01, crateMat, hw - 0.01, hh - 0.017, 0, g);
    rbox(0.036, 0.034, B.d + 0.016, 0.01, crateMat, -hw + 0.01, hh - 0.017, 0, g);
    // Nervios verticales en las caras largas.
    for (let i = -3; i <= 3; i++) {
      for (const s of [-1, 1]) rbox(0.03, B.h - 0.08, 0.012, 0.005, crateMat, i * (B.w / 8), -0.03, s * (hd + 0.004), g);
    }
    // Asas en las caras cortas: un hueco oscuro rehundido.
    for (const s of [-1, 1]) rbox(0.008, 0.045, 0.2, 0.02, crateDark, s * (hw + 0.002), hh - 0.075, 0, g);
    // Etiqueta.
    const label = new Mesh(new PlaneGeometry(0.16, 0.1), labelMat);
    label.position.set(0.25, -0.02, hd + 0.0115);
    g.add(label);
    return g;
  }
  const projectBox = { group: crate() };
  scene.add(projectBox.group);
  const others = [-0.15, -1.55].map(z => {
    const c = crate();
    c.position.set(cv.x, cv.top + B.h / 2, z);
    scene.add(c);
    return c;
  });
  // Pila de cajas vacías junto a la cinta.
  [0, 1, 2].forEach(i => {
    const c = crate();
    c.position.set(cv.x + 1.0, FLOOR + B.h / 2 + 0.002 + i * (B.h - 0.02), -2.25);
    c.rotation.y = Math.PI / 2 + (i - 1) * 0.02;
    scene.add(c);
  });

  // ---------- Mesa de trabajo ----------
  const tb = LAYOUT.table;
  const table = new Group();
  rbox(tb.w, 0.04, tb.d, 0.008, laminate, tb.x, tb.top - 0.02, tb.z, table);
  rbox(tb.w - 0.04, 0.05, tb.d - 0.04, 0.004, powder, tb.x, tb.top - 0.065, tb.z, table); // bastidor bajo el tablero
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = tb.x + sx * (tb.w / 2 - 0.06), z = tb.z + sz * (tb.d / 2 - 0.06);
    rbox(0.05, tb.top - FLOOR - 0.15, 0.05, 0.004, powder, x, (tb.top + FLOOR - 0.03) / 2, z, table);
    foot(table, x, z, FLOOR + 0.06);
  }
  rbox(tb.w - 0.1, 0.03, tb.d - 0.1, 0.004, powder, tb.x, FLOOR + 0.2, tb.z, table); // balda inferior
  scene.add(table);

  // Brazo.
  const links: Record<string, Object3D> = {};
  let ready = false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(modelUrl, gltf => {
    gltf.scene.traverse(obj => {
      if (['link1', 'link2', 'link3', 'wrist'].includes(obj.name)) links[obj.name] = obj;
      const m = obj as Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      const mat = m.material as MeshStandardMaterial;
      const role = mat.name.split('.')[0];
      const set = (hex: string, r: number, metal = 0) => { mat.color.set(hex); mat.roughness = r; mat.metalness = metal; };
      if (role === 'shell') set(C.shell, 0.36);
      else if (role === 'dark') set(C.dark, 0.5, 0.1);
      else if (role === 'metal') set(C.metal, 0.32, 0.85);
      else if (role === 'plinth') set(C.panel, 0.55, 0.05);
      else if (role === 'night') set(C.night, 0.35);
      else if (role === 'label') set('#f8f4f1', 0.5);
      else if (role === 'accent' || role === 'accenttext') {
        set(C.cyan, 0.35);
        mat.emissive = new Color(C.cyan);
        mat.emissiveIntensity = role === 'accent' ? 1.6 : 0.5;
      }
    });
    scene.add(gltf.scene);
    ready = true;
    dirty = true;
    onReady();
  });

  // Estado actual.
  let state: CellState | null = null;
  let joints: Joints = solve({ yaw: 0, reach: 1.75, height: 1.95 });
  let dirty = true;
  const tmp = new Vector3();

  function apply(s: CellState) {
    state = s;
    joints = solve(s.arm);
    if (ready) {
      links.link1.rotation.y = rad(joints.a1);
      links.link2.rotation.z = -rad(joints.a2);
      links.link3.rotation.z = -rad(joints.a3);
      links.wrist.rotation.z = -rad(joints.a5);
    }
    // La caja de proyectos: en la cinta, en el útil o en la mesa.
    const bx = projectBox.group;
    if (s.box === 'held') {
      toolPoint(s.arm, tmp);
      bx.position.set(tmp.x, tmp.y - B.h / 2, tmp.z);
      bx.rotation.y = rad(s.arm.yaw) - rad(targetFor(BOX_ON_CONVEYOR).yaw);
    } else if (s.box === 'table') {
      bx.position.set(BOX_ON_TABLE.x, BOX_ON_TABLE.y - B.h / 2, BOX_ON_TABLE.z);
      bx.rotation.y = rad(targetFor(BOX_ON_TABLE).yaw) - rad(targetFor(BOX_ON_CONVEYOR).yaw);
    } else {
      bx.position.set(BOX_ON_CONVEYOR.x, BOX_ON_CONVEYOR.y - B.h / 2, BOX_ON_CONVEYOR.z);
      bx.rotation.y = 0;
    }
    camera.position.copy(s.cam);
    camera.up.copy(s.up ?? UP);
    camera.lookAt(s.look);
    dirty = true;
    return joints;
  }

  function resize() {
    const w = canvas.clientWidth, hh = canvas.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    // En vertical se abre el ángulo para que el encuadre siga incluyendo lo importante.
    camera.fov = w / hh < 1 ? MathUtils.clamp(34 / Math.pow(w / hh, 0.75), 34, 62) : 34;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  function render() {
    if (!dirty || !ready) return;
    renderer.render(scene, camera);
    dirty = false;
  }

  /** Posición en pantalla (px) y tamaño aparente del interior de la caja de proyectos. */
  function boxScreenRect() {
    const g = projectBox.group;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
      const v = new Vector3(sx * (B.w / 2 - 0.03), -B.h / 2 + 0.03, sz * (B.d / 2 - 0.03));
      g.localToWorld(v);
      v.project(camera);
      return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight };
    });
    const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
    return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  return {
    apply, render, resize, boxScreenRect,
    get joints() { return joints; },
    get ready() { return ready; },
    get state() { return state; },
    others,
  };
}
