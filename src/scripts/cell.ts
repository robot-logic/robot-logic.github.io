// La oficina de Robot.logic en 3D: un escritorio con el monitor y, al lado, la célula con el brazo, la cinta,
// la mesa y las cajas. La escena no decide nada: recibe un estado (cámara, brazo, caja, pantalla) y lo dibuja.
import {
  ACESFilmicToneMapping, AmbientLight, CanvasTexture, ClampToEdgeWrapping, Color, CylinderGeometry, DirectionalLight,
  Fog, Group, HemisphereLight, MathUtils, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace,
  TextureLoader, TorusGeometry, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { drawScreen, SCREEN_W, SCREEN_H, type ScreenName } from './screens';

// Geometría del brazo, en metros, medida sobre el modelo CAD.
const A2 = { r: 0.33, y: 1.33 };
const L2 = 1.39;
const L3 = Math.hypot(1.42, 0.06);
const PHI3 = Math.atan2(0.06, 1.42);
export const TOOL = 0.83;
export const FLOOR = -0.097;
const UP = new Vector3(0, 1, 0);
const rad = MathUtils.degToRad;
const deg = MathUtils.radToDeg;

export interface ArmTarget { yaw: number; reach: number; height: number }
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
export function toolPoint(t: ArmTarget, out = new Vector3()) {
  const a = rad(t.yaw);
  return out.set(t.reach * Math.cos(a), t.height, -t.reach * Math.sin(a));
}
export function targetFor(p: { x: number; y: number; z: number }): ArmTarget {
  return { yaw: deg(Math.atan2(-p.z, p.x)), reach: Math.hypot(p.x, p.z), height: p.y };
}

// Distribución.
export const LAYOUT = {
  conveyor: { x: 2.25, z0: -2.6, z1: 2.6, top: 0.78, width: 0.95 },
  table: { x: 0.35, z: -2.15, top: 0.62, w: 1.5, d: 0.95 },
  box: { w: 0.92, h: 0.36, d: 0.68 },
  desk: { x: -4.4, z: 1.7, top: FLOOR + 0.75, w: 1.6, d: 0.8 },
};
const B = LAYOUT.box;
const D = LAYOUT.desk;
export const BOX_ON_CONVEYOR = new Vector3(LAYOUT.conveyor.x, LAYOUT.conveyor.top + B.h, 1.25);
export const BOX_ON_TABLE = new Vector3(LAYOUT.table.x, LAYOUT.table.top + B.h, LAYOUT.table.z);
// Pantalla del monitor, mirando hacia +z.
export const SCREEN = { w: 0.62, h: 0.62 * SCREEN_H / SCREEN_W, center: new Vector3(D.x, D.top + 0.33, D.z - 0.18) };

export type BoxMode = 'conveyor' | 'held' | 'table';
export interface CellState { cam: Vector3; look: Vector3; arm: ArmTarget; box: BoxMode; open: number; up?: Vector3; screen: ScreenName }

export function createCell(canvas: HTMLCanvasElement, base: string, onReady: () => void) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  const bg = new Color('#eef0f3');
  scene.background = bg;
  scene.fog = new Fog(bg, 14, 30);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;

  const camera = new PerspectiveCamera(34, 1, 0.02, 80);
  // Sombreado de contacto (oclusión ambiental) en pantallas grandes: da peso a los objetos.
  let composer: EffectComposer | null = null;
  let ao: GTAOPass | null = null;
  if (innerWidth >= 900) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    ao = new GTAOPass(scene, camera, canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
    ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12 });
    ao.blendIntensity = 0.85;
    composer.addPass(ao);
    composer.addPass(new OutputPass());
  }

  // Luz de oficina: cielo claro, sol entrando por el ventanal y un relleno suave.
  scene.add(new HemisphereLight(0xffffff, 0xd9d4cc, 1.1));
  const sun = new DirectionalLight(0xfff3e2, 2.6);
  sun.position.set(-9, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  const fill = new DirectionalLight(0xe6f2ff, 0.6);
  fill.position.set(6, 5, 8);
  scene.add(sun, fill, new AmbientLight(0xffffff, 0.15));

  // ---------- Texturas generadas ----------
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
  const brushed = canvasTex(512, (g, s) => {
    g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const y = rand() * s, l = 40 + rand() * 260, v = 110 + rand() * 60;
      g.strokeStyle = `rgba(${v},${v},${v},${0.25 + rand() * 0.35})`;
      g.lineWidth = 0.6 + rand();
      g.beginPath(); g.moveTo(rand() * s, y); g.lineTo(rand() * s + l, y + (rand() - 0.5) * 1.5); g.stroke();
    }
  });
  const grain = canvasTex(256, (g, s) => {
    const d = g.createImageData(s, s);
    for (let i = 0; i < d.data.length; i += 4) { const v = 120 + rand() * 40; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  });
  // Roble claro para el suelo: tablas con veta.
  const oak = canvasTex(1024, (g, s) => {
    const plank = s / 8;
    for (let i = 0; i < 8; i++) {
      const v = 200 + rand() * 16;
      g.fillStyle = `rgb(${v}, ${Math.round(v * 0.87)}, ${Math.round(v * 0.72)})`;
      g.fillRect(0, i * plank, s, plank);
      for (let k = 0; k < 70; k++) {
        const y = i * plank + rand() * plank;
        g.strokeStyle = `rgba(120, 85, 50, ${0.03 + rand() * 0.06})`;
        g.lineWidth = 0.6 + rand() * 1.4;
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= s; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + k) * 2);
        g.stroke();
      }
      g.fillStyle = 'rgba(90, 65, 40, .3)'; g.fillRect(0, i * plank, s, 1.5);
      g.fillRect(rand() * s, i * plank, 1.5, plank);
    }
  }, true);
  const wood = canvasTex(512, (g, s) => {
    g.fillStyle = '#e6d6bf'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 120; k++) {
      const y = rand() * s;
      g.strokeStyle = `rgba(150, 110, 70, ${0.04 + rand() * 0.06})`; g.lineWidth = 0.8 + rand() * 1.5;
      g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 1.5); g.stroke();
    }
  }, true);

  // ---------- Materiales ----------
  const aluminium = new MeshPhysicalMaterial({ color: '#c9ced6', metalness: 1, roughness: 0.38, roughnessMap: brushed, anisotropy: 0.7 });
  const darkAlu = new MeshPhysicalMaterial({ color: '#4a505b', metalness: 0.9, roughness: 0.42, roughnessMap: brushed, anisotropy: 0.5 });
  const chrome = new MeshPhysicalMaterial({ color: '#d7dbe2', metalness: 1, roughness: 0.16 });
  const rubber = new MeshStandardMaterial({ color: '#1a1b1f', roughness: 0.9 });
  const powderNavy = new MeshPhysicalMaterial({ color: '#0a1638', metalness: 0.25, roughness: 0.48, roughnessMap: grain, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const powderWhite = new MeshPhysicalMaterial({ color: '#f2f2f0', metalness: 0.1, roughness: 0.45, roughnessMap: grain, clearcoat: 0.2 });
  const laminate = new MeshPhysicalMaterial({ color: '#e3e5e8', roughness: 0.55, roughnessMap: grain, clearcoat: 0.15, clearcoatRoughness: 0.5 });
  const crateMat = new MeshPhysicalMaterial({ color: '#173a8c', roughness: 0.42, roughnessMap: grain, clearcoat: 0.3, clearcoatRoughness: 0.35 });
  const crateDark = new MeshStandardMaterial({ color: '#07112e', roughness: 0.8 });
  const wallMat = new MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.92 });
  const blackPlastic = new MeshPhysicalMaterial({ color: '#16181d', roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const cyanLed = new MeshStandardMaterial({ color: '#19e3ee', emissive: new Color('#19e3ee'), emissiveIntensity: 1.6 });

  const shadowy = <T extends Mesh>(m: T) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const rbox = (w: number, h: number, d: number, r: number, mat: MeshStandardMaterial, x = 0, y = 0, z = 0, parent?: Object3D) => {
    const m = shadowy(new Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)), mat));
    m.position.set(x, y, z);
    parent?.add(m);
    return m;
  };
  const cyl = (r: number, h: number, mat: MeshStandardMaterial, seg = 24) => shadowy(new Mesh(new CylinderGeometry(r, r, h, seg), mat));
  function foot(parent: Object3D, x: number, z: number, top: number) {
    const rod = cyl(0.009, top - FLOOR - 0.03, chrome, 12); rod.position.set(x, (top + FLOOR + 0.03) / 2, z);
    const nut = cyl(0.016, 0.012, chrome, 6); nut.position.set(x, top - 0.006, z);
    const pad = cyl(0.035, 0.022, rubber, 28); pad.position.set(x, FLOOR + 0.011, z);
    parent.add(rod, nut, pad);
  }

  // ---------- Sala ----------
  oak.repeat.set(9, 9);
  const floor = new Mesh(new PlaneGeometry(40, 40), new MeshPhysicalMaterial({ map: oak, roughness: 0.55, roughnessMap: grain, clearcoat: 0.3, clearcoatRoughness: 0.4 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR;
  floor.receiveShadow = true;
  scene.add(floor);
  const backWall = new Mesh(new PlaneGeometry(16, 3.4), wallMat);
  backWall.position.set(-1, FLOOR + 1.7, -4.1);
  backWall.receiveShadow = true;
  const sideWall = new Mesh(new PlaneGeometry(10, 3.4), wallMat);
  sideWall.rotation.y = Math.PI / 2;
  sideWall.position.set(-7.2, FLOOR + 1.7, 0.9);
  sideWall.receiveShadow = true;
  scene.add(backWall, sideWall);
  const glass = new Mesh(new PlaneGeometry(5.2, 2.2), new MeshStandardMaterial({ color: '#ffffff', emissive: new Color('#eaf4ff'), emissiveIntensity: 1.1 }));
  glass.rotation.y = Math.PI / 2;
  glass.position.set(-7.19, FLOOR + 1.6, 0.9);
  scene.add(glass);
  for (let i = 0; i <= 4; i++) rbox(0.06, 2.3, 0.06, 0.01, powderWhite, -7.15, FLOOR + 1.6, 0.9 - 2.6 + i * 1.3, scene);
  rbox(0.08, 0.06, 5.3, 0.01, powderWhite, -7.15, FLOOR + 2.73, 0.9, scene);
  rbox(0.08, 0.06, 5.3, 0.01, powderWhite, -7.15, FLOOR + 0.47, 0.9, scene);
  rbox(16, 0.08, 0.015, 0.004, powderWhite, -1, FLOOR + 0.04, -4.09, scene);
  const tapeMat = new MeshStandardMaterial({ color: '#19c6d0', roughness: 0.7 });
  const zone = { x0: -1.6, x1: 3.1, z0: -2.95, z1: 2.95, w: 0.06 };
  ([[zone.x0, zone.z0, zone.x1, zone.z0], [zone.x1, zone.z0, zone.x1, zone.z1], [zone.x1, zone.z1, zone.x0, zone.z1], [zone.x0, zone.z1, zone.x0, zone.z0]] as const)
    .forEach(([ax, az, bx, bz]) => {
      const tape = new Mesh(new PlaneGeometry(Math.hypot(bx - ax, bz - az) + zone.w, zone.w), tapeMat);
      tape.rotation.x = -Math.PI / 2;
      tape.rotation.z = -Math.atan2(bz - az, bx - ax);
      tape.position.set((ax + bx) / 2, FLOOR + 0.001, (az + bz) / 2);
      tape.receiveShadow = true;
      scene.add(tape);
    });

  // ---------- Escritorio con monitor ----------
  const desk = new Group();
  rbox(D.w, 0.03, D.d, 0.008, new MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 }), D.x, D.top - 0.015, D.z, desk);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) rbox(0.05, D.top - FLOOR - 0.03, 0.05, 0.01, powderWhite, D.x + sx * (D.w / 2 - 0.08), (D.top + FLOOR) / 2 - 0.015, D.z + sz * (D.d / 2 - 0.1), desk);
    rbox(0.05, 0.05, D.d - 0.15, 0.01, powderWhite, D.x + sx * (D.w / 2 - 0.08), D.top - 0.06, D.z, desk);
  }
  rbox(D.w - 0.2, 0.05, 0.05, 0.01, powderWhite, D.x, D.top - 0.06, D.z - D.d / 2 + 0.1, desk);
  const S = SCREEN;
  rbox(0.24, 0.012, 0.18, 0.006, darkAlu, S.center.x, D.top + 0.006, S.center.z - 0.04, desk);
  rbox(0.05, 0.2, 0.03, 0.008, darkAlu, S.center.x, D.top + 0.11, S.center.z - 0.06, desk);
  rbox(S.w + 0.022, S.h + 0.022, 0.025, 0.006, blackPlastic, S.center.x, S.center.y, S.center.z - 0.013, desk);
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = SCREEN_W; screenCanvas.height = SCREEN_H;
  const screenTex = new CanvasTexture(screenCanvas);
  screenTex.colorSpace = SRGBColorSpace;
  screenTex.anisotropy = maxAniso;
  screenTex.wrapS = screenTex.wrapT = ClampToEdgeWrapping;
  const screen = new Mesh(new PlaneGeometry(S.w, S.h), new MeshStandardMaterial({ color: '#000000', emissive: new Color('#ffffff'), emissiveMap: screenTex, emissiveIntensity: 1, roughness: 0.3 }));
  screen.position.copy(S.center);
  desk.add(screen);
  let currentScreen = '';
  function setScreen(name: ScreenName) {
    if (name === currentScreen) return;
    currentScreen = name;
    drawScreen(screenCanvas.getContext('2d')!, name, base, () => { if (currentScreen === name) { screenTex.needsUpdate = true; dirty = true; } });
    screenTex.needsUpdate = true;
    dirty = true;
  }
  // Teclado, ratón, taza, libreta y lámpara.
  rbox(0.44, 0.018, 0.14, 0.006, powderWhite, D.x - 0.02, D.top + 0.009, D.z + 0.12, desk);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) rbox(0.024, 0.006, 0.024, 0.003, laminate, D.x - 0.2 + c * 0.029, D.top + 0.02, D.z + 0.075 + r * 0.03, desk);
  rbox(0.06, 0.022, 0.1, 0.02, powderWhite, D.x + 0.3, D.top + 0.011, D.z + 0.13, desk);
  const mugMat = new MeshPhysicalMaterial({ color: '#19c6d0', roughness: 0.3, clearcoat: 0.6 });
  const mug = cyl(0.04, 0.095, mugMat, 32);
  mug.position.set(D.x - 0.42, D.top + 0.048, D.z - 0.12); desk.add(mug);
  const handle = shadowy(new Mesh(new TorusGeometry(0.025, 0.007, 10, 20), mugMat));
  handle.position.set(D.x - 0.375, D.top + 0.05, D.z - 0.12); desk.add(handle);
  rbox(0.21, 0.012, 0.29, 0.004, powderNavy, D.x - 0.55, D.top + 0.006, D.z + 0.12, desk).rotation.y = 0.15;
  const lampBase = cyl(0.07, 0.015, darkAlu, 32); lampBase.position.set(D.x + 0.64, D.top + 0.008, D.z - 0.24); desk.add(lampBase);
  rbox(0.018, 0.42, 0.018, 0.006, darkAlu, D.x + 0.64, D.top + 0.22, D.z - 0.22, desk).rotation.x = 0.25;
  rbox(0.18, 0.03, 0.08, 0.012, darkAlu, D.x + 0.58, D.top + 0.43, D.z - 0.14, desk).rotation.y = 0.4;
  const chair = new Group();
  rbox(0.48, 0.07, 0.46, 0.03, blackPlastic, 0, 0.47, 0, chair);
  rbox(0.46, 0.5, 0.05, 0.04, blackPlastic, 0, 0.8, 0.23, chair);
  const post = cyl(0.025, 0.36, chrome, 16); post.position.y = 0.26; chair.add(post);
  for (let i = 0; i < 5; i++) {
    const leg = rbox(0.3, 0.025, 0.04, 0.01, blackPlastic, 0, 0.08, 0, chair);
    leg.rotation.y = i * Math.PI * 2 / 5; leg.translateX(0.15);
  }
  chair.position.set(D.x + 1.05, FLOOR, D.z + 0.55);
  chair.rotation.y = -0.9;
  scene.add(desk, chair);
  const pot = cyl(0.17, 0.4, new MeshPhysicalMaterial({ color: '#f4f2ee', roughness: 0.6 }), 32);
  pot.position.set(D.x - 1.3, FLOOR + 0.2, D.z - 0.5); scene.add(pot);
  const leafMat = new MeshStandardMaterial({ color: '#4e7a4e', roughness: 0.6 });
  for (let i = 0; i < 14; i++) {
    const leaf = shadowy(new Mesh(new SphereGeometry(0.13, 16, 10), leafMat));
    leaf.scale.set(0.5, 1.4, 0.18);
    const a = i * 2.4;
    leaf.position.set(pot.position.x + Math.cos(a) * 0.12, FLOOR + 0.55 + (i % 5) * 0.1, pot.position.z + Math.sin(a) * 0.12);
    leaf.rotation.set(Math.cos(a) * 0.6, a, Math.sin(a) * 0.6);
    scene.add(leaf);
  }

  // ---------- Más oficina: vistas, estantería, pizarra, lámparas y segunda mesa ----------
  // Vista exterior del ventanal: cielo claro y árboles desenfocados.
  const view = canvasTex(1024, (g, s) => {
    const sky = g.createLinearGradient(0, 0, 0, s);
    sky.addColorStop(0, '#cfe3f7'); sky.addColorStop(0.6, '#eef5fb'); sky.addColorStop(1, '#f6f3ea');
    g.fillStyle = sky; g.fillRect(0, 0, s, s);
    g.filter = 'blur(18px)';
    for (let i = 0; i < 60; i++) {
      const x = rand() * s, y = s * (0.55 + rand() * 0.3), r = 40 + rand() * 110;
      g.fillStyle = `rgba(${70 + rand() * 40}, ${120 + rand() * 40}, ${70 + rand() * 30}, .55)`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(220, 214, 200, .8)'; g.fillRect(0, s * 0.84, s, s * 0.16);
    g.filter = 'none';
  }, true);
  view.wrapS = view.wrapT = ClampToEdgeWrapping;
  (glass.material as MeshStandardMaterial).emissiveMap = view;
  (glass.material as MeshStandardMaterial).color.set('#000000');
  (glass.material as MeshStandardMaterial).emissiveIntensity = 1.15;
  (glass.material as MeshStandardMaterial).needsUpdate = true;

  // Alfombra bajo el escritorio.
  const rugTex = canvasTex(256, (g, s) => {
    g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) { const v = 190 + rand() * 50; g.fillStyle = `rgba(${v},${v - 4},${v - 10},.5)`; g.fillRect(rand() * s, rand() * s, 2, 2); }
  }, true);
  rugTex.repeat.set(6, 5);
  const rug = rbox(2.6, 0.012, 2.0, 0.005, new MeshStandardMaterial({ map: rugTex, roughness: 0.95 }), D.x + 0.1, FLOOR + 0.006, D.z + 0.3, scene);
  rug.castShadow = false;

  // Estantería con libros, archivadores y una planta pequeña.
  const shelf = new Group();
  const shelfX = -5.6, shelfZ = -3.85, shelfW = 1.8, shelfH = 2.0, shelfD = 0.36;
  const oakMat = new MeshPhysicalMaterial({ map: wood, roughness: 0.55, clearcoat: 0.2 });
  for (const sx of [-1, 1]) rbox(0.025, shelfH, shelfD, 0.004, oakMat, shelfX + sx * shelfW / 2, FLOOR + shelfH / 2, shelfZ, shelf);
  for (let i = 0; i <= 4; i++) rbox(shelfW, 0.025, shelfD, 0.004, oakMat, shelfX, FLOOR + 0.05 + i * 0.48, shelfZ, shelf);
  const bookColors = ['#0a1638', '#173a8c', '#e9e4dc', '#19c6d0', '#c9ced6', '#2d3d6b', '#f2efe9', '#8aa0c8'];
  for (let i = 0; i < 4; i++) {
    let x = shelfX - shelfW / 2 + 0.05;
    const y0 = FLOOR + 0.0625 + i * 0.48;
    while (x < shelfX + shelfW / 2 - 0.12) {
      if (rand() < 0.12) { x += 0.12 + rand() * 0.2; continue; }
      const w = 0.025 + rand() * 0.03, h = 0.24 + rand() * 0.12;
      const b = rbox(w, h, 0.22 + rand() * 0.05, 0.003, new MeshStandardMaterial({ color: bookColors[Math.floor(rand() * bookColors.length)], roughness: 0.7 }), x + w / 2, y0 + h / 2, shelfZ + 0.02, shelf);
      if (rand() < 0.08) { b.rotation.z = 0.25; }
      x += w + 0.004;
    }
  }
  const smallPot = cyl(0.07, 0.12, new MeshPhysicalMaterial({ color: '#f4f2ee', roughness: 0.5 }), 24);
  smallPot.position.set(shelfX + 0.6, FLOOR + 1.98 + 0.06, shelfZ); shelf.add(smallPot);
  scene.add(shelf);

  // Pizarra con el mapa de un proceso.
  const boardTex = canvasTex(1024, (g, s) => {
    g.fillStyle = '#fbfbfa'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#0a1638'; g.lineWidth = 6; g.lineCap = 'round';
    const box = (x: number, y: number, w: number, h: number, c = '#0a1638') => { g.strokeStyle = c; g.strokeRect(x, y, w, h); };
    box(80, 240, 200, 120); box(420, 240, 200, 120, '#08959f'); box(760, 240, 200, 120);
    box(420, 560, 200, 120);
    g.strokeStyle = '#0a1638';
    [[280, 300, 420, 300], [620, 300, 760, 300], [520, 360, 520, 560]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); });
    g.fillStyle = '#0a1638'; g.font = '600 40px "Inter Variable", Inter, sans-serif';
    g.fillText('Entrada', 110, 312); g.fillText('Salida', 800, 312); g.fillText('Revisión', 440, 632);
    g.fillStyle = '#08959f'; g.fillText('Lógica', 455, 312);
    g.fillStyle = '#0a1638'; g.font = '600 64px "Outfit Variable", Outfit, sans-serif'; g.fillText('Proceso actual', 80, 140);
    g.strokeStyle = '#19c6d0'; g.lineWidth = 10; g.beginPath(); g.moveTo(80, 170); g.lineTo(520, 170); g.stroke();
  }, true);
  boardTex.wrapS = boardTex.wrapT = ClampToEdgeWrapping;
  const board = new Mesh(new PlaneGeometry(1.8, 1.0), new MeshStandardMaterial({ map: boardTex, roughness: 0.3 }));
  board.position.set(-2.9, FLOOR + 1.55, -4.085);
  scene.add(board);
  rbox(1.84, 1.04, 0.02, 0.006, aluminium, -2.9, FLOOR + 1.55, -4.098, scene);
  rbox(0.6, 0.03, 0.06, 0.005, aluminium, -2.9, FLOOR + 1.03, -4.07, scene);

  // Cuadro con el logo en la pared lateral... en la pared del fondo, junto a la estantería.
  const printTex = canvasTex(512, (g, s) => {
    g.fillStyle = '#0a1638'; g.fillRect(0, 0, s, s);
    const k = s * 0.5 / 292; g.save(); g.translate(s * 0.27, s * 0.18); g.scale(k, k);
    g.fillStyle = '#f4f2ee';
    g.beginPath(); g.arc(140, 22, 22, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.roundRect(135, 36, 10, 64, 3); g.fill();
    g.beginPath(); g.roundRect(0, 96, 278, 196, 64); g.fill();
    g.fillStyle = '#0a1638'; g.beginPath(); g.roundRect(38, 154, 201, 76, 38); g.fill();
    g.fillStyle = '#19e3ee'; g.beginPath(); g.roundRect(67, 188, 132, 7, 3.5); g.fill();
    g.beginPath(); g.arc(199, 191.5, 21.5, 0, Math.PI * 2); g.fill();
    g.restore();
    g.fillStyle = '#f4f2ee'; g.font = '600 64px "Outfit Variable", Outfit, sans-serif'; g.textAlign = 'center';
    g.fillText('Robot.logic', s / 2, s * 0.86);
  }, true);
  printTex.wrapS = printTex.wrapT = ClampToEdgeWrapping;
  rbox(0.74, 0.74, 0.03, 0.004, powderWhite, -1.2, FLOOR + 1.6, -4.08, scene);
  const print = new Mesh(new PlaneGeometry(0.62, 0.62), new MeshStandardMaterial({ map: printTex, roughness: 0.4 }));
  print.position.set(-1.2, FLOOR + 1.6, -4.062); scene.add(print);

  // Segunda mesa, de espaldas a la primera, con un portátil.
  const desk2 = new Group();
  const d2z = D.z - 1.75;
  rbox(D.w, 0.03, D.d, 0.008, new MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.3 }), D.x, D.top - 0.015, d2z, desk2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(0.05, D.top - FLOOR - 0.03, 0.05, 0.01, powderWhite, D.x + sx * (D.w / 2 - 0.08), (D.top + FLOOR) / 2 - 0.015, d2z + sz * (D.d / 2 - 0.1), desk2);
  rbox(0.34, 0.012, 0.24, 0.006, darkAlu, D.x + 0.2, D.top + 0.006, d2z, desk2);
  const lid = rbox(0.34, 0.22, 0.008, 0.006, darkAlu, D.x + 0.2, D.top + 0.115, d2z - 0.12, desk2); lid.rotation.x = -0.25;
  const lidScreen = new Mesh(new PlaneGeometry(0.31, 0.19), new MeshStandardMaterial({ color: '#000000', emissive: new Color('#ffffff'), emissiveMap: screenTex, emissiveIntensity: 0.9 }));
  lidScreen.position.set(D.x + 0.2, D.top + 0.115, d2z - 0.115); lidScreen.rotation.x = -0.25; lidScreen.rotation.y = Math.PI; lidScreen.position.z -= 0.006;
  desk2.add(lidScreen);
  desk2.rotation.y = 0; scene.add(desk2);
  const chair2 = chair.clone(); chair2.position.set(D.x - 0.2, FLOOR, d2z - 0.85); chair2.rotation.y = Math.PI + 0.2; scene.add(chair2);

  // Lámparas colgantes sobre las mesas.
  const shadeMat = new MeshPhysicalMaterial({ color: '#f2f2f0', roughness: 0.4, side: 2 });
  for (const z of [D.z - 0.1, d2z]) {
    const cable = cyl(0.004, 1.2, rubber, 6); cable.position.set(D.x, FLOOR + 2.95, z); scene.add(cable);
    const shade = shadowy(new Mesh(new CylinderGeometry(0.06, 0.22, 0.2, 40, 1, true), shadeMat));
    shade.position.set(D.x, FLOOR + 2.3, z); scene.add(shade);
    const bulbGlow = new Mesh(new SphereGeometry(0.045, 16, 10), new MeshStandardMaterial({ color: '#fff6e5', emissive: new Color('#fff3dc'), emissiveIntensity: 2 }));
    bulbGlow.position.set(D.x, FLOOR + 2.24, z); scene.add(bulbGlow);
  }
  // Planta grande junto al ventanal.
  const bigPot = cyl(0.22, 0.5, new MeshPhysicalMaterial({ color: '#0a1638', roughness: 0.5, clearcoat: 0.3 }), 32);
  bigPot.position.set(-6.6, FLOOR + 0.25, -3.2); scene.add(bigPot);
  for (let i = 0; i < 26; i++) {
    const leaf = shadowy(new Mesh(new SphereGeometry(0.16, 16, 10), leafMat));
    leaf.scale.set(0.55, 1.3, 0.12);
    const a = i * 2.4, r = 0.1 + (i % 4) * 0.06;
    leaf.position.set(-6.6 + Math.cos(a) * r, FLOOR + 0.75 + (i % 7) * 0.16, -3.2 + Math.sin(a) * r);
    leaf.rotation.set(Math.cos(a) * 0.7, a, Math.sin(a) * 0.7);
    scene.add(leaf);
  }

  // ---------- Cinta de rodillos ----------
  const conv = new Group();
  const cv = LAYOUT.conveyor;
  const len = cv.z1 - cv.z0, zc = (cv.z0 + cv.z1) / 2;
  for (const side of [-1, 1]) {
    const x = cv.x + side * (cv.width / 2 + 0.025);
    rbox(0.05, 0.13, len, 0.006, aluminium, x, cv.top - 0.045, zc, conv);
    rbox(0.004, 0.012, len - 0.01, 0.001, darkAlu, x + side * 0.025, cv.top - 0.045, zc, conv);
    rbox(0.012, 0.05, len - 0.1, 0.004, darkAlu, x - side * 0.004, cv.top + 0.075, zc, conv);
    for (let z = cv.z0 + 0.3; z < cv.z1; z += 0.8) rbox(0.016, 0.07, 0.03, 0.003, chrome, x, cv.top + 0.03, z, conv);
  }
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
  rbox(0.22, 0.2, 0.26, 0.02, darkAlu, cv.x + cv.width / 2 + 0.17, cv.top - 0.16, cv.z1 - 0.25, conv);
  const motorCan = cyl(0.075, 0.24, darkAlu, 32); motorCan.rotation.z = Math.PI / 2; motorCan.position.set(cv.x + cv.width / 2 + 0.38, cv.top - 0.16, cv.z1 - 0.25); conv.add(motorCan);
  const sensor = rbox(0.03, 0.05, 0.03, 0.004, darkAlu, cv.x - cv.width / 2 - 0.05, cv.top + 0.12, 0.55, conv);
  const led = new Mesh(new CylinderGeometry(0.006, 0.006, 0.004, 12), cyanLed);
  led.rotation.z = Math.PI / 2; led.position.set(sensor.position.x - 0.016, sensor.position.y + 0.01, sensor.position.z); conv.add(led);
  scene.add(conv);

  // ---------- Cajas ----------
  const labelTex = canvasTex(512, (g, s) => {
    g.fillStyle = '#f4f1ec'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#0a1638'; g.font = '600 92px "Outfit Variable", Outfit, sans-serif'; g.textBaseline = 'middle';
    g.fillText('Robot.', 40, s * 0.36);
    const w = g.measureText('Robot.').width;
    g.fillStyle = '#0aa9b3'; g.fillText('logic', 40 + w, s * 0.36);
    g.fillStyle = '#0a1638';
    for (let i = 0; i < 38; i++) g.fillRect(40 + i * 11, s * 0.6, rand() > 0.5 ? 6 : 3, s * 0.26);
  }, true);
  labelTex.wrapS = labelTex.wrapT = ClampToEdgeWrapping;
  const labelMat = new MeshStandardMaterial({ map: labelTex, roughness: 0.6 });
  function crate() {
    const g = new Group();
    const t = 0.022, r = 0.012, hw = B.w / 2, hd = B.d / 2, hh = B.h / 2;
    rbox(B.w - 0.02, t, B.d - 0.02, 0.008, crateMat, 0, -hh + t / 2, 0, g);
    rbox(B.w, B.h - 0.03, t, r, crateMat, 0, -0.015, hd - t / 2, g);
    rbox(B.w, B.h - 0.03, t, r, crateMat, 0, -0.015, -hd + t / 2, g);
    rbox(t, B.h - 0.03, B.d, r, crateMat, hw - t / 2, -0.015, 0, g);
    rbox(t, B.h - 0.03, B.d, r, crateMat, -hw + t / 2, -0.015, 0, g);
    rbox(B.w + 0.016, 0.034, 0.036, 0.01, crateMat, 0, hh - 0.017, hd - 0.01, g);
    rbox(B.w + 0.016, 0.034, 0.036, 0.01, crateMat, 0, hh - 0.017, -hd + 0.01, g);
    rbox(0.036, 0.034, B.d + 0.016, 0.01, crateMat, hw - 0.01, hh - 0.017, 0, g);
    rbox(0.036, 0.034, B.d + 0.016, 0.01, crateMat, -hw + 0.01, hh - 0.017, 0, g);
    for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) rbox(0.03, B.h - 0.08, 0.012, 0.005, crateMat, i * (B.w / 8), -0.03, s * (hd + 0.004), g);
    for (const s of [-1, 1]) rbox(0.008, 0.045, 0.2, 0.02, crateDark, s * (hw + 0.002), hh - 0.075, 0, g);
    const label = new Mesh(new PlaneGeometry(0.16, 0.1), labelMat);
    label.position.set(0.25, -0.02, hd + 0.0115);
    g.add(label);
    return g;
  }

  // Caja de proyectos: un objeto por proyecto dentro.
  const projectBox = crate();
  const inner = -B.h / 2 + 0.022;
  // 1. Claqueta: el editor de vídeo.
  const clap = new Group();
  const stripes = canvasTex(256, (g, s) => {
    g.fillStyle = '#16181d'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#f4f2ee';
    for (let i = -2; i < 8; i++) { g.beginPath(); g.moveTo(i * 48, 0); g.lineTo(i * 48 + 24, 0); g.lineTo(i * 48 + 64, s); g.lineTo(i * 48 + 40, s); g.fill(); }
  }, true);
  stripes.wrapS = stripes.wrapT = ClampToEdgeWrapping;
  rbox(0.26, 0.018, 0.2, 0.005, blackPlastic, 0, 0.009, 0, clap);
  const slateTex = canvasTex(512, (g, s) => {
    g.fillStyle = '#1d2027'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#f4f2ee'; g.lineWidth = 6;
    g.strokeRect(20, 20, s - 40, s - 40);
    g.beginPath(); g.moveTo(20, s * 0.45); g.lineTo(s - 20, s * 0.45); g.moveTo(s / 2, s * 0.45); g.lineTo(s / 2, s - 20); g.stroke();
    g.fillStyle = '#f4f2ee'; g.font = '600 46px "Inter Variable", Inter, sans-serif';
    g.fillText('EDITOR', 44, 110); g.fillText('DE VÍDEO', 44, 170);
    g.font = '500 34px "Inter Variable", Inter, sans-serif';
    g.fillText('ESCENA', 44, s * 0.45 + 60); g.fillText('TOMA', s / 2 + 24, s * 0.45 + 60);
    g.font = '600 80px "Outfit Variable", Outfit, sans-serif';
    g.fillText('01', 70, s - 60); g.fillText('03', s / 2 + 50, s - 60);
  }, true);
  slateTex.wrapS = slateTex.wrapT = ClampToEdgeWrapping;
  const slate = new Mesh(new PlaneGeometry(0.24, 0.16), new MeshStandardMaterial({ map: slateTex, roughness: 0.6 }));
  slate.rotation.set(-Math.PI / 2, 0, Math.PI); slate.position.set(0, 0.0185, 0.015); clap.add(slate);
  rbox(0.26, 0.016, 0.045, 0.004, new MeshStandardMaterial({ map: stripes, roughness: 0.5 }), 0, 0.034, -0.078, clap).rotation.x = -0.35;
  clap.position.set(-0.27, inner, 0.02);
  clap.rotation.y = 0.12;
  // 2. Móvil con un vídeo del canal.
  const phone = new Group();
  rbox(0.085, 0.009, 0.175, 0.012, blackPlastic, 0, 0.0045, 0, phone);
  const phoneTex = new TextureLoader().load(`${base}/media/videos/cinematica.webp`, () => { dirty = true; });
  phoneTex.colorSpace = SRGBColorSpace;
  const phoneMat = new MeshStandardMaterial({ color: '#000000', emissive: new Color('#ffffff'), emissiveMap: phoneTex, emissiveIntensity: 0.95, roughness: 0.2 });
  const phoneScreen = new Mesh(new PlaneGeometry(0.076, 0.162), phoneMat);
  phoneScreen.rotation.x = -Math.PI / 2; phoneScreen.position.y = 0.0095; phone.add(phoneScreen);
  phone.position.set(0.02, inner, 0.0);
  phone.rotation.y = -0.25;
  // 3. Bombilla: la próxima idea.
  const bulb = new Group();
  const glassBulb = shadowy(new Mesh(new SphereGeometry(0.055, 32, 20), new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transmission: 0.5, thickness: 0.02, emissive: new Color('#bff7fb'), emissiveIntensity: 0.4 })));
  glassBulb.scale.set(1, 1.15, 1);
  const neck = cyl(0.03, 0.045, chrome, 24);
  neck.position.y = -0.07;
  bulb.add(glassBulb, neck);
  bulb.rotation.z = Math.PI / 2.2;
  bulb.position.set(0.28, inner + 0.055, 0.03);
  projectBox.add(clap, phone, bulb);
  const items: Object3D[] = [clap, phone, bulb];
  // Al final los tres objetos suben hacia la cámara y crecen hasta ocupar la vista.
  const present = [
    { obj: clap, pos: new Vector3(0.27, inner + 0.22, 0.0), rotY: 0, scale: 1.3 },
    { obj: phone, pos: new Vector3(0.0, inner + 0.24, 0.0), rotY: 0, scale: 1.55 },
    { obj: bulb, pos: new Vector3(-0.28, inner + 0.26, 0.0), rotY: 0, scale: 1.8 },
  ].map(p => ({ ...p, from: p.obj.position.clone(), fromRotY: p.obj.rotation.y }));
  scene.add(projectBox);

  [-0.15, -1.55].forEach(z => { const c = crate(); c.position.set(cv.x, cv.top + B.h / 2, z); scene.add(c); });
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
  rbox(tb.w - 0.04, 0.05, tb.d - 0.04, 0.004, powderNavy, tb.x, tb.top - 0.065, tb.z, table);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = tb.x + sx * (tb.w / 2 - 0.06), z = tb.z + sz * (tb.d / 2 - 0.06);
    rbox(0.05, tb.top - FLOOR - 0.15, 0.05, 0.004, powderNavy, x, (tb.top + FLOOR - 0.03) / 2, z, table);
    foot(table, x, z, FLOOR + 0.06);
  }
  rbox(tb.w - 0.1, 0.03, tb.d - 0.1, 0.004, powderNavy, tb.x, FLOOR + 0.2, tb.z, table);
  scene.add(table);

  // ---------- Brazo ----------
  const links: Record<string, Object3D> = {};
  let ready = false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(`${base}/models/brazo-robot-logic.glb`, gltf => {
    gltf.scene.traverse(obj => {
      if (['link1', 'link2', 'link3', 'wrist'].includes(obj.name)) links[obj.name] = obj;
      const m = obj as Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      const mat = m.material as MeshStandardMaterial;
      const role = mat.name.split('.')[0];
      const set = (hex: string, r: number, metal = 0) => { mat.color.set(hex); mat.roughness = r; mat.metalness = metal; };
      if (role === 'shell') set('#f1eee9', 0.34);
      else if (role === 'dark') set('#15171d', 0.5, 0.1);
      else if (role === 'metal') set('#9aa2ae', 0.3, 0.85);
      else if (role === 'plinth') set('#0a1638', 0.5, 0.05);
      else if (role === 'night') set('#0a1638', 0.35);
      else if (role === 'label') set('#f8f4f1', 0.5);
      else if (role === 'accent' || role === 'accenttext') {
        set('#19e3ee', 0.35);
        mat.emissive = new Color('#19e3ee');
        mat.emissiveIntensity = role === 'accent' ? 1.2 : 0.4;
      }
    });
    scene.add(gltf.scene);
    ready = true;
    dirty = true;
    onReady();
  });

  // ---------- Estado ----------
  let joints: Joints = solve({ yaw: 0, reach: 1.75, height: 1.95 });
  let dirty = true;
  const tmp = new Vector3();
  const yawPick = rad(targetFor(BOX_ON_CONVEYOR).yaw);

  function apply(s: CellState) {
    joints = solve(s.arm);
    if (ready) {
      links.link1.rotation.y = rad(joints.a1);
      links.link2.rotation.z = -rad(joints.a2);
      links.link3.rotation.z = -rad(joints.a3);
      links.wrist.rotation.z = -rad(joints.a5);
    }
    if (s.box === 'held') {
      toolPoint(s.arm, tmp);
      projectBox.position.set(tmp.x, tmp.y - B.h / 2, tmp.z);
      projectBox.rotation.y = rad(s.arm.yaw) - yawPick;
    } else if (s.box === 'table') {
      projectBox.position.set(BOX_ON_TABLE.x, BOX_ON_TABLE.y - B.h / 2, BOX_ON_TABLE.z);
      projectBox.rotation.y = rad(targetFor(BOX_ON_TABLE).yaw) - yawPick;
    } else {
      projectBox.position.set(BOX_ON_CONVEYOR.x, BOX_ON_CONVEYOR.y - B.h / 2, BOX_ON_CONVEYOR.z);
      projectBox.rotation.y = 0;
    }
    const k = MathUtils.smoothstep(s.open, 1, 2);
    present.forEach(p => {
      p.obj.position.lerpVectors(p.from, p.pos, k);
      p.obj.rotation.y = MathUtils.lerp(p.fromRotY, p.rotY, k);
      p.obj.scale.setScalar(MathUtils.lerp(1, p.scale, k));
    });
    setScreen(s.screen);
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
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(w, hh);
    camera.aspect = w / hh;
    camera.fov = w / hh < 1 ? MathUtils.clamp(34 / Math.pow(w / hh, 0.75), 34, 62) : 34;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  function render() {
    if (!dirty || !ready) return;
    if (composer) composer.render(); else renderer.render(scene, camera);
    dirty = false;
  }

  /** Posición en pantalla de cada objeto de la caja, para colocar su etiqueta. */
  function itemScreenPoints() {
    const down = camera.up.clone().multiplyScalar(-1);
    return items.map(it => {
      const v = new Vector3();
      it.getWorldPosition(v);
      v.addScaledVector(down, 0.11 * it.scale.x);
      v.project(camera);
      return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight };
    });
  }

  return { apply, render, resize, itemScreenPoints, get joints() { return joints; } };
}
