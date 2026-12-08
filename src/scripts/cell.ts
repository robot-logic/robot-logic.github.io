// La oficina de Robot.logic en 3D: un escritorio con el monitor y, al lado, la célula con el brazo, la cinta,
// la mesa y las cajas. La escena no decide nada: recibe un estado (cámara, brazo, caja, pantalla) y lo dibuja.
import {
  ACESFilmicToneMapping, AmbientLight, CanvasTexture, ClampToEdgeWrapping, Color, CylinderGeometry, DirectionalLight,
  Fog, Group, HemisphereLight, MathUtils, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace,
  Texture, TextureLoader, TorusGeometry, Vector3, VideoTexture, WebGLRenderer, Shape, ExtrudeGeometry, ConeGeometry, Quaternion,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { drawBoard, drawScreen, drawDevice, setQuestionChoice, SCREEN_W, SCREEN_H, type ScreenName } from './screens';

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
// Pantalla del monitor ASUS (modelo CAD), mirando hacia +z.
export const SCREEN = { w: 0.48, h: 0.27, center: new Vector3(D.x, D.top + 0.075 + 0.1615, D.z - 0.2 + 0.0012) };
// Estantería (modelo de Poly Haven) apoyada en la pared del fondo, a la izquierda de la pizarra.
export const SHELF = { x: -5.6, z: -3.72 };
export const BOARD = { x: -2.9, y: FLOOR + 1.5, z: -4.085, w: 1.8, h: 1.0 };
export const BOOKS = ['Apps y automatización', 'Claude para empresas', 'Marketing digital'];

export type BoxMode = 'conveyor' | 'held' | 'table';
export interface CellState {
  cam: Vector3; look: Vector3; arm: ArmTarget; box: BoxMode; open: number; up?: Vector3; screen: ScreenName;
  ipad?: number; book?: number; video?: string; playing?: boolean; step?: number;
}

export function createCell(canvas: HTMLCanvasElement, base: string, onReady: () => void) {
  let dirty = true;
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
  // Luz ambiente real: HDRI de un estudio luminoso (Poly Haven, CC0).
  new HDRLoader().load(`${base}/textures/oficina.hdr`, hdr => {
    scene.environment = pmrem.fromEquirectangular(hdr).texture;
    scene.environmentIntensity = 0.75;
    hdr.dispose();
    dirty = true;
  });
  const loader0 = new GLTFLoader();
  loader0.setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new TextureLoader();
  const pbr = (name: string, repeat: number) => {
    const t = (m: string, color = false) => {
      const tx = texLoader.load(`${base}/textures/${name}_${m}.webp`, () => { dirty = true; });
      tx.wrapS = tx.wrapT = RepeatWrapping;
      tx.repeat.set(repeat, repeat);
      tx.anisotropy = renderer.capabilities.getMaxAnisotropy();
      if (color) tx.colorSpace = SRGBColorSpace;
      return tx;
    };
    return { map: t('Diffuse', true), roughnessMap: t('Rough'), normalMap: t('nor_gl') };
  };
  // Materiales de ambientCG (CC0): color, rugosidad, normales y, si lo hay, metal.
  const acg = (id: string, repeat: number, metal = false) => {
    const t = (m: string, color = false) => {
      const tx = texLoader.load(`${base}/textures/acg/${id}_${m}.webp`, () => { dirty = true; });
      tx.wrapS = tx.wrapT = RepeatWrapping;
      tx.repeat.set(repeat, repeat);
      tx.anisotropy = renderer.capabilities.getMaxAnisotropy();
      if (color) tx.colorSpace = SRGBColorSpace;
      return tx;
    };
    return { map: t('Color', true), roughnessMap: t('Roughness'), normalMap: t('NormalGL'), ...(metal ? { metalnessMap: t('Metalness') } : {}) };
  };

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
  const wood = canvasTex(512, (g, s) => {
    g.fillStyle = '#e6d6bf'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 120; k++) {
      const y = rand() * s;
      g.strokeStyle = `rgba(150, 110, 70, ${0.04 + rand() * 0.06})`; g.lineWidth = 0.8 + rand() * 1.5;
      g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 1.5); g.stroke();
    }
  }, true);

  // ---------- Materiales ----------
  const aluminium = new MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 1, ...acg('Metal051A', 2, true) });
  const darkAlu = new MeshPhysicalMaterial({ color: '#4a505b', metalness: 0.9, roughness: 0.42, roughnessMap: brushed, anisotropy: 0.5 });
  const chrome = new MeshPhysicalMaterial({ color: '#d7dbe2', metalness: 1, roughness: 0.16 });
  const rubber = new MeshStandardMaterial({ color: '#1a1b1f', roughness: 0.9 });
  const powderNavy = new MeshPhysicalMaterial({ color: '#0a1638', metalness: 0.25, roughness: 0.48, roughnessMap: grain, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const powderWhite = new MeshPhysicalMaterial({ color: '#f2f2f0', metalness: 0.1, roughness: 0.45, roughnessMap: grain, clearcoat: 0.2 });
  const laminate = new MeshPhysicalMaterial({ color: '#e3e5e8', roughness: 0.55, roughnessMap: grain, clearcoat: 0.15, clearcoatRoughness: 0.5 });
  const crateMat = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 1, clearcoat: 0.2, clearcoatRoughness: 0.4, ...acg('Plastic008', 2) });
  const crateDark = new MeshStandardMaterial({ color: '#07112e', roughness: 0.8 });
  const wallMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, ...acg('Plaster001', 3) });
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
  const floor = new Mesh(new PlaneGeometry(40, 40), new MeshPhysicalMaterial({ roughness: 1, clearcoat: 0.2, clearcoatRoughness: 0.5, ...acg('WoodFloor051', 14) }));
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
  rbox(D.w, 0.03, D.d, 0.008, new MeshPhysicalMaterial({ roughness: 1, clearcoat: 0.3, clearcoatRoughness: 0.35, ...acg('Wood090A', 1) }), D.x, D.top - 0.015, D.z, desk);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) rbox(0.05, D.top - FLOOR - 0.03, 0.05, 0.01, powderWhite, D.x + sx * (D.w / 2 - 0.08), (D.top + FLOOR) / 2 - 0.015, D.z + sz * (D.d / 2 - 0.1), desk);
    rbox(0.05, 0.05, D.d - 0.15, 0.01, powderWhite, D.x + sx * (D.w / 2 - 0.08), D.top - 0.06, D.z, desk);
  }
  rbox(D.w - 0.2, 0.05, 0.05, 0.01, powderWhite, D.x, D.top - 0.06, D.z - D.d / 2 + 0.1, desk);
  const S = SCREEN;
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
  // ---------- Dispositivos del escritorio ----------
  // Cada pantalla guarda su marco (centro, normal, vertical y tamaño) para que el recorrido sepa
  // dónde poner la cámara y dónde encajar el contenido HTML encima.
  const frames: Record<string, { mesh: Mesh; w: number; h: number }> = {};
  const glassMat = (tex: Texture | null, intensity = 1) =>
    new MeshPhysicalMaterial({ color: '#000000', emissive: new Color('#ffffff'), emissiveMap: tex, emissiveIntensity: intensity, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  function canvasScreen(w: number, h: number) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = maxAniso;
    return { c, g: c.getContext('2d')!, t };
  }
  frames.monitor = { mesh: screen, w: S.w, h: S.h };

  // iPad en un soporte de aluminio, en horizontal y algo inclinado hacia atrás.
  const ipadScr = canvasScreen(1400, 1000);
  drawDevice(ipadScr.g, 'ipad-off', 0, base, () => { ipadScr.t.needsUpdate = true; dirty = true; });
  const ipad = new Group();
  const ipadBody = rbox(0.2478, 0.1789, 0.0064, 0.012, aluminium, 0, 0, -0.0032, ipad);
  void ipadBody;
  rbox(0.2448, 0.1759, 0.0012, 0.01, blackPlastic, 0, 0, 0.0006, ipad);
  const ipadMat = glassMat(ipadScr.t, 0);
  const ipadScreen = new Mesh(new PlaneGeometry(0.2328, 0.1638), ipadMat);
  ipadScreen.position.z = 0.0013;
  ipad.add(ipadScreen);
  const ipadStand = new Group();
  rbox(0.14, 0.006, 0.12, 0.003, aluminium, 0, 0.003, 0, ipadStand);
  const back = rbox(0.12, 0.13, 0.006, 0.003, aluminium, 0, 0.065, -0.045, ipadStand); back.rotation.x = -0.28;
  rbox(0.14, 0.012, 0.012, 0.004, aluminium, 0, 0.012, 0.035, ipadStand);
  ipad.position.set(0, 0.095, 0.0);
  ipad.rotation.x = -0.26;
  ipadStand.add(ipad);
  ipadStand.position.set(D.x - 0.53, D.top, D.z - 0.06);
  ipadStand.rotation.y = 0.28;
  scene.add(ipadStand);
  frames.ipad = { mesh: ipadScreen, w: 0.2328, h: 0.1638 };

  // Móvil en un soporte, en vertical, reproduciendo los vídeos del canal.
  const video = document.createElement('video');
  Object.assign(video, { muted: true, loop: true, playsInline: true, crossOrigin: 'anonymous', preload: 'none' });
  video.setAttribute('muted', ''); video.setAttribute('playsinline', '');
  const videoTex = new VideoTexture(video); videoTex.colorSpace = SRGBColorSpace;
  const posterTex = new TextureLoader().load(`${base}/media/videos/cinematica.webp`, () => { dirty = true; });
  posterTex.colorSpace = SRGBColorSpace;
  // Móvil realista: marco metálico, cristal frontal con isla, botones laterales y módulo de cámaras detrás.
  const frameMat = new MeshPhysicalMaterial({ color: '#5d6068', metalness: 0.95, roughness: 0.28 });
  const backGlass = new MeshPhysicalMaterial({ color: '#d9dde3', roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.4 });
  const frontGlass = new MeshPhysicalMaterial({ color: '#050608', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  const lensMat = new MeshPhysicalMaterial({ color: '#0b0d12', roughness: 0.05, metalness: 0.2, clearcoat: 1 });
  const phoneDesk = new Group();
  const phoneDev = new Group();
  const PW = 0.0716, PH = 0.1476;
  rbox(PW, PH, 0.0082, 0.0115, frameMat, 0, 0, -0.0041, phoneDev);
  rbox(PW - 0.0014, PH - 0.0014, 0.0008, 0.011, backGlass, 0, 0, -0.0084, phoneDev);
  rbox(PW - 0.001, PH - 0.001, 0.0008, 0.011, frontGlass, 0, 0, 0.0001, phoneDev);
  const phoneDeskMat = glassMat(posterTex, 0.95);
  const phoneDeskScreen = new Mesh(new PlaneGeometry(0.0672, 0.1432), phoneDeskMat);
  phoneDeskScreen.position.z = 0.0006;
  phoneDev.add(phoneDeskScreen);
  rbox(0.019, 0.0056, 0.0004, 0.0027, frontGlass, 0, 0.0655, 0.0009, phoneDev); // isla
  rbox(0.0014, 0.022, 0.003, 0.0006, frameMat, PW / 2 + 0.0004, 0.028, -0.0041, phoneDev); // botón de encendido
  rbox(0.0014, 0.014, 0.003, 0.0006, frameMat, -PW / 2 - 0.0004, 0.036, -0.0041, phoneDev);
  rbox(0.0014, 0.014, 0.003, 0.0006, frameMat, -PW / 2 - 0.0004, 0.018, -0.0041, phoneDev);
  rbox(0.031, 0.031, 0.0016, 0.007, backGlass, -0.0165, 0.0545, -0.0095, phoneDev); // módulo de cámaras
  [[-0.0237, 0.0617], [-0.0093, 0.0545], [-0.0237, 0.0473]].forEach(([x, y]) => {
    const ring = cyl(0.0058, 0.0016, frameMat, 28); ring.rotation.x = Math.PI / 2; ring.position.set(x, y, -0.0108); phoneDev.add(ring);
    const lens = cyl(0.0042, 0.0018, lensMat, 28); lens.rotation.x = Math.PI / 2; lens.position.set(x, y, -0.0111); phoneDev.add(lens);
  });
  phoneDev.position.set(0, 0.088, 0.006);
  phoneDev.rotation.x = -0.3;
  // Soporte de aluminio: base redonda y respaldo inclinado.
  const standBase = cyl(0.042, 0.007, aluminium, 48); standBase.position.y = 0.0035; phoneDesk.add(standBase);
  const pBack = rbox(0.05, 0.1, 0.005, 0.0025, aluminium, 0, 0.055, -0.016, phoneDesk); pBack.rotation.x = -0.3;
  rbox(0.06, 0.01, 0.012, 0.004, aluminium, 0, 0.012, 0.03, phoneDesk);
  phoneDesk.add(phoneDev);
  phoneDesk.position.set(D.x + 0.5, D.top, D.z + 0.04);
  phoneDesk.rotation.y = -0.36;
  scene.add(phoneDesk);
  frames.phone = { mesh: phoneDeskScreen, w: 0.0672, h: 0.1432 };
  let videoSlug = '';
  function setVideo(slug: string, playing: boolean) {
    if (slug && slug !== videoSlug) {
      videoSlug = slug;
      video.src = `${base}/media/videos/${slug}.mp4`;
      video.poster = `${base}/media/videos/${slug}.webp`;
      phoneDeskMat.emissiveMap = posterTex;
      new TextureLoader().load(video.poster, t => { t.colorSpace = SRGBColorSpace; if (video.paused) { phoneDeskMat.emissiveMap = t; phoneDeskMat.needsUpdate = true; dirty = true; } });
    }
    if (playing && video.paused && video.src) {
      video.play().then(() => { phoneDeskMat.emissiveMap = videoTex; phoneDeskMat.needsUpdate = true; }).catch(() => {});
    } else if (!playing && !video.paused) video.pause();
  }

  // (Los cuatro pasos se escriben en la pizarra; ver más abajo.)

  // Tres libros en la estantería: uno por servicio, con el lomo hacia la sala.
  const bookCols = [['#0a1638', '#19e3ee'], ['#f3efe8', '#0a1638'], ['#19c6d0', '#0a1638']];
  const books: Group[] = [];
  const bookBase = new Vector3(SHELF.x - 0.52, FLOOR + 1.322, -3.49);
  BOOKS.forEach((title, i) => {
    const [bg, fg] = bookCols[i];
    // El lomo se dibuja en un lienzo con su misma proporción (estrecho y alto) para que el texto no se deforme.
    const sc = document.createElement('canvas'); sc.width = 180; sc.height = 1040;
    const sg = sc.getContext('2d')!;
    const paint = () => {
      sg.fillStyle = bg; sg.fillRect(0, 0, sc.width, sc.height);
      sg.fillStyle = fg; sg.fillRect(30, 40, 120, 8); sg.fillRect(30, sc.height - 48, 120, 8);
      sg.save(); sg.translate(sc.width / 2 + 22, sc.height - 110); sg.rotate(-Math.PI / 2);
      sg.font = '650 64px "Outfit Variable", Outfit, sans-serif';
      const words = title.split(' ');
      const [l1, l2] = words.length > 2 ? [words.slice(0, 2).join(' '), words.slice(2).join(' ')] : [title, ''];
      sg.fillText(l1, 0, l2 ? -40 : 0);
      if (l2) sg.fillText(l2, 0, 36);
      sg.restore();
    };
    paint();
    const spineTex = new CanvasTexture(sc); spineTex.colorSpace = SRGBColorSpace; spineTex.anisotropy = maxAniso;
    document.fonts?.ready.then(() => { paint(); spineTex.needsUpdate = true; dirty = true; });
    spineTex.wrapS = spineTex.wrapT = ClampToEdgeWrapping;
    const coverMat = new MeshPhysicalMaterial({ color: bg, roughness: 0.55, clearcoat: 0.2 });
    const pages = new MeshStandardMaterial({ color: '#f1ece0', roughness: 0.9 });
    const book = new Group();
    const w = 0.045, h = 0.26, d = 0.19;
    rbox(w, h, d, 0.004, coverMat, 0, h / 2, 0, book);
    rbox(w - 0.008, h - 0.01, d - 0.004, 0.002, pages, 0, h / 2, -0.004, book);
    const spine = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: spineTex, roughness: 0.5 }));
    spine.position.set(0, h / 2, d / 2 + 0.0008);
    book.add(spine);
    book.position.set(bookBase.x + i * 0.052, bookBase.y, bookBase.z);
    book.userData.z = bookBase.z;
    scene.add(book);
    books.push(book);
    frames[`book${i}`] = { mesh: spine, w, h };
  });

  // Libros corrientes a los dos lados de los tres del servicio, con algún libro tumbado y uno inclinado.
  {
    const tones = ['#c9b79c', '#7d8a9e', '#e9e4da', '#a35d45', '#8e9d86', '#3d4a5c', '#d8cfc0', '#b9a07a', '#56606e', '#efe9df', '#94775c', '#6f7f73'];
    const pagesMat = new MeshStandardMaterial({ color: '#efe8da', roughness: 0.9 });
    const mats = tones.map(c => new MeshPhysicalMaterial({ color: c, roughness: 0.7, clearcoat: 0.1 }));
    let k = 0;
    const put = (x: number, w: number, h: number, d: number, tilt = 0, lying = false) => {
      const b = new Group();
      if (lying) {
        rbox(d, w, h, 0.003, mats[k % mats.length], 0, w / 2, 0, b);
      } else {
        rbox(w, h, d, 0.003, mats[k % mats.length], 0, h / 2, 0, b);
        rbox(w - 0.006, h - 0.008, d - 0.004, 0.002, pagesMat, 0, h / 2, -0.003, b);
      }
      b.position.set(x, bookBase.y, bookBase.z - (0.19 - d) / 2);
      b.rotation.z = tilt;
      scene.add(b); k++;
    };
    // izquierda
    let x = bookBase.x - 0.035;
    [[0.034, 0.24, 0.18], [0.028, 0.22, 0.17], [0.04, 0.27, 0.2], [0.03, 0.23, 0.17], [0.026, 0.21, 0.16], [0.036, 0.25, 0.19], [0.03, 0.24, 0.18]]
      .forEach(([w, h, d]) => { put(x - w / 2, w, h, d); x -= w + 0.003; });
    put(x - 0.03, 0.03, 0.24, 0.18, 0.28);
    // derecha: unos libros de pie y una pila tumbada
    x = bookBase.x + 2 * 0.052 + 0.03;
    [[0.032, 0.25, 0.19], [0.027, 0.22, 0.17], [0.038, 0.26, 0.19], [0.03, 0.2, 0.16]]
      .forEach(([w, h, d]) => { put(x + w / 2, w, h, d); x += w + 0.003; });
    let y = 0;
    [[0.035, 0.24, 0.17], [0.028, 0.22, 0.16], [0.032, 0.2, 0.15]].forEach(([w, h, d]) => {
      const b = new Group(); rbox(h, w, d, 0.003, mats[k++ % mats.length], 0, w / 2, 0, b);
      b.position.set(x + 0.15, bookBase.y + y, bookBase.z - 0.01); b.rotation.y = 0.08 * (k % 3 - 1); scene.add(b); y += w;
    });
  }

  // Teclado, ratón, taza, libreta y lámpara.
  rbox(0.44, 0.018, 0.14, 0.006, powderWhite, D.x - 0.02, D.top + 0.009, D.z + 0.12, desk);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) rbox(0.024, 0.006, 0.024, 0.003, laminate, D.x - 0.2 + c * 0.029, D.top + 0.02, D.z + 0.075 + r * 0.03, desk);
  const mugMat = new MeshPhysicalMaterial({ color: '#f4f2ee', roughness: 0.3, clearcoat: 0.6 });
  const mugLogo = new CanvasTexture((() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 384;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, c.width, c.height);
    // La marca dos veces, para que se vea desde cualquier lado.
    for (const cx of [256, 768]) {
      g.save(); g.translate(cx - 70, 70); g.scale(0.5, 0.5);
      g.fillStyle = '#0a1638';
      g.beginPath(); g.arc(140, 22, 22, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.roundRect(135, 36, 10, 64, 3); g.fill();
      g.beginPath(); g.roundRect(0, 96, 278, 196, 64); g.fill();
      g.fillStyle = '#f4f2ee'; g.beginPath(); g.roundRect(38, 154, 201, 76, 38); g.fill();
      g.fillStyle = '#08959f'; g.beginPath(); g.roundRect(67, 188, 132, 7, 3.5); g.fill();
      g.beginPath(); g.arc(199, 191.5, 21.5, 0, Math.PI * 2); g.fill();
      g.restore();
      g.font = '650 54px "Outfit Variable", Outfit, sans-serif'; g.textAlign = 'center';
      g.fillStyle = '#0a1638'; g.fillText('Robot.', cx - 38, 300);
      g.fillStyle = '#08959f'; g.textAlign = 'left'; g.fillText('logic', cx + 8 - 38 + 0, 300);
    }
    g.fillStyle = '#19c6d0'; g.fillRect(0, c.height - 26, c.width, 26);
    return c;
  })());
  mugLogo.colorSpace = SRGBColorSpace; mugLogo.anisotropy = maxAniso;
  const mugSide = new MeshPhysicalMaterial({ map: mugLogo, roughness: 0.3, clearcoat: 0.6 });
  const mug = shadowy(new Mesh(new CylinderGeometry(0.04, 0.037, 0.095, 48, 1, false), [mugSide, mugMat, mugMat]));
  mug.position.set(D.x + 0.66, D.top + 0.048, D.z - 0.2); mug.rotation.y = -Math.PI / 2; desk.add(mug);
  const handle = shadowy(new Mesh(new TorusGeometry(0.025, 0.007, 10, 20), mugMat));
  handle.position.set(D.x + 0.705, D.top + 0.05, D.z - 0.2); desk.add(handle);
  scene.add(desk);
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
  const rug = rbox(2.6, 0.012, 2.0, 0.005, new MeshStandardMaterial({ roughness: 1, ...acg('Carpet016', 3) }), D.x + 0.1, FLOOR + 0.006, D.z + 0.3, scene);
  rug.castShadow = false;


  // Pizarra blanca: los cuatro pasos escritos a rotulador. El paso del que se habla se rodea.
  const boardCanvas = document.createElement('canvas'); boardCanvas.width = 2304; boardCanvas.height = 1280;
  const boardTex = new CanvasTexture(boardCanvas); boardTex.colorSpace = SRGBColorSpace; boardTex.anisotropy = maxAniso;
  const board = new Mesh(new PlaneGeometry(BOARD.w, BOARD.h), new MeshPhysicalMaterial({ map: boardTex, roughness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.2 }));
  board.position.set(BOARD.x, BOARD.y, BOARD.z);
  scene.add(board);
  rbox(BOARD.w + 0.04, BOARD.h + 0.04, 0.02, 0.006, aluminium, BOARD.x, BOARD.y, BOARD.z - 0.013, scene);
  rbox(0.7, 0.025, 0.06, 0.005, aluminium, BOARD.x, BOARD.y - BOARD.h / 2 - 0.03, BOARD.z + 0.02, scene);
  [['#0a1638', -0.2], ['#08959f', -0.12], ['#c2412d', -0.04]].forEach(([c, dx]) => {
    const m = cyl(0.009, 0.12, new MeshPhysicalMaterial({ color: c as string, roughness: 0.4 }), 16);
    m.rotation.z = Math.PI / 2; m.position.set(BOARD.x + (dx as number), BOARD.y - BOARD.h / 2 - 0.006, BOARD.z + 0.03); scene.add(m);
  });
  frames.board = { mesh: board, w: BOARD.w, h: BOARD.h };
  let boardStep = -1;
  function setStep(i: number) {
    if (i === boardStep) return;
    boardStep = i;
    drawBoard(boardCanvas.getContext('2d')!, i, () => { boardTex.needsUpdate = true; dirty = true; });
    boardTex.needsUpdate = true;
  }
  setStep(0);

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

  // Muebles y objetos reales de Poly Haven (CC0), colocados en Blender.
  loader0.load(`${base}/models/oficina.glb`, g => {
    g.scene.traverse(o => { const m = o as Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(g.scene);
    dirty = true;
  });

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

  // Caja final: su contenido depende del servicio que se elija en el monitor.
  // Cada objeto representa una de las tres piezas del servicio (las etiquetas del servicio).
  const projectBox = crate();
  const inner = -B.h / 2 + 0.022;
  const deviceScreen = (w: number, h: number, kind: string) => {
    const sc = canvasScreen(Math.round(w * 4000), Math.round(h * 4000));
    drawDevice(sc.g, kind, 0, base, () => { sc.t.needsUpdate = true; dirty = true; });
    return new Mesh(new PlaneGeometry(w, h), glassMat(sc.t, 0.95));
  };
  const flatDevice = (w: number, d: number, kind: string, frame = blackPlastic) => {
    const g = new Group();
    rbox(w, 0.009, d, Math.min(w, d) * 0.12, frame, 0, 0.0045, 0, g);
    const sc = deviceScreen(w - 0.008, d - 0.008, kind);
    sc.rotation.set(-Math.PI / 2, 0, Math.PI); sc.position.y = 0.0093;
    g.add(sc);
    return g;
  };
  function gear(r: number, teeth: number, mat: MeshStandardMaterial) {
    const sh = new Shape();
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = (i / (teeth * 2)) * Math.PI * 2, a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 ? r * 0.82 : r;
      if (i === 0) sh.moveTo(Math.cos(a0) * rr, Math.sin(a0) * rr); else sh.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
      sh.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr);
    }
    const hole = new Shape(); hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true); sh.holes.push(hole);
    const geo = new ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 6 });
    const m = shadowy(new Mesh(geo, mat)); m.rotation.x = -Math.PI / 2;
    return m;
  }
  const accentMat = new MeshPhysicalMaterial({ color: '#19c6d0', roughness: 0.35, clearcoat: 0.5 });
  const whiteMat = new MeshPhysicalMaterial({ color: '#f4f2ee', roughness: 0.45, clearcoat: 0.3 });
  const sets: Object3D[][] = [];
  // Apps y automatización: apps internas (móvil con la app), integraciones (engranajes), paneles (tableta).
  {
    const a = flatDevice(0.075, 0.155, 'app-phone'); a.rotation.y = 0.1;
    const b = new Group(); const g1 = gear(0.07, 12, aluminium); const g2 = gear(0.045, 9, accentMat); g2.position.set(0.085, 0.004, 0.05); b.add(g1, g2);
    const c = flatDevice(0.24, 0.17, 'app-panel', aluminium); c.rotation.y = -0.05;
    sets.push([a, b, c]);
  }
  // Claude para empresas: diagnóstico (lupa), piloto (bocadillo de chat), formación (libreta).
  {
    const a = new Group();
    const ring = shadowy(new Mesh(new TorusGeometry(0.055, 0.009, 16, 48), blackPlastic)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
    const lens = new Mesh(new CylinderGeometry(0.052, 0.052, 0.004, 40), new MeshPhysicalMaterial({ color: '#dff6f8', transmission: 0.7, roughness: 0.05, thickness: 0.01 })); lens.position.y = 0.01;
    const handle = rbox(0.11, 0.016, 0.022, 0.008, blackPlastic, 0.11, 0.01, 0.0, a); handle.rotation.y = 0;
    a.add(ring, lens); a.rotation.y = 0.6;
    const b = new Group();
    rbox(0.2, 0.03, 0.13, 0.04, accentMat, 0, 0.015, 0, b);
    const tail = shadowy(new Mesh(new ConeGeometry(0.025, 0.05, 3), accentMat)); tail.rotation.set(-Math.PI / 2, 0, Math.PI / 5); tail.position.set(-0.06, 0.015, 0.075); b.add(tail);
    [-0.05, 0, 0.05].forEach(x => { const d = cyl(0.012, 0.004, whiteMat, 20); d.position.set(x, 0.032, 0); b.add(d); });
    const c = new Group();
    rbox(0.15, 0.016, 0.2, 0.006, new MeshPhysicalMaterial({ color: '#0a1638', roughness: 0.6 }), 0, 0.008, 0, c);
    const pagesTex = canvasTex(512, (g, s) => {
      g.fillStyle = '#f7f4ee'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#0a1638'; g.font = '650 44px "Outfit Variable", Outfit, sans-serif'; g.fillText('Formación', 40, 80);
      for (let i = 0; i < 6; i++) { g.strokeStyle = '#08959f'; g.lineWidth = 6; g.strokeRect(44, 130 + i * 60, 28, 28); g.fillStyle = '#5a6886'; g.fillRect(96, 140 + i * 60, 260 + (i * 37) % 120, 10); }
    }, true);
    const page = new Mesh(new PlaneGeometry(0.135, 0.185), new MeshStandardMaterial({ map: pagesTex, roughness: 0.8 }));
    page.rotation.set(-Math.PI / 2, 0, Math.PI); page.position.y = 0.0165; c.add(page);
    sets.push([a, b, c]);
  }
  // Marketing digital: contenidos (claqueta), vídeo corto (móvil con un vídeo del canal), medición (gráfica de barras).
  {
    const a = new Group();
    const stripes = canvasTex(256, (g, s) => {
      g.fillStyle = '#16181d'; g.fillRect(0, 0, s, s); g.fillStyle = '#f4f2ee';
      for (let i = -2; i < 8; i++) { g.beginPath(); g.moveTo(i * 48, 0); g.lineTo(i * 48 + 24, 0); g.lineTo(i * 48 + 64, s); g.lineTo(i * 48 + 40, s); g.fill(); }
    }, true);
    rbox(0.24, 0.018, 0.17, 0.005, blackPlastic, 0, 0.009, 0, a);
    rbox(0.24, 0.016, 0.042, 0.004, new MeshStandardMaterial({ map: stripes, roughness: 0.5 }), 0, 0.034, -0.065, a).rotation.x = -0.35;
    const b = flatDevice(0.075, 0.155, 'video-phone');
    const c = new Group();
    rbox(0.2, 0.012, 0.13, 0.006, whiteMat, 0, 0.006, 0, c);
    [0.04, 0.07, 0.11].forEach((h, i) => rbox(0.04, h, 0.04, 0.005, i === 2 ? accentMat : new MeshPhysicalMaterial({ color: '#0a1638', roughness: 0.5 }), -0.06 + i * 0.06, 0.012 + h / 2, 0, c));
    sets.push([a, b, c]);
  }
  const slots = [new Vector3(-0.29, inner, 0.02), new Vector3(0.0, inner, 0.0), new Vector3(0.29, inner, 0.02)];
  const lifted = [new Vector3(-0.28, inner + 0.25, 0), new Vector3(0, inner + 0.27, 0), new Vector3(0.28, inner + 0.25, 0)];
  sets.forEach(set => set.forEach((o, i) => { o.position.copy(slots[i]); o.visible = false; projectBox.add(o); }));
  let choice = 0;
  function setChoice(i: number, picked = true) {
    choice = i;
    setQuestionChoice(picked ? i : -1);
    if (currentScreen === 'pregunta') { currentScreen = ''; setScreen('pregunta'); }
    sets.forEach((set, k) => set.forEach(o => { o.visible = k === i; }));
    dirty = true;
  }
  setChoice(0, false);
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
  const paintedWhite = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 1, metalness: 1, ...acg('Metal016', 1, true) });
  rbox(tb.w - 0.04, 0.05, tb.d - 0.04, 0.004, paintedWhite, tb.x, tb.top - 0.065, tb.z, table);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = tb.x + sx * (tb.w / 2 - 0.06), z = tb.z + sz * (tb.d / 2 - 0.06);
    rbox(0.05, tb.top - FLOOR - 0.15, 0.05, 0.004, paintedWhite, x, (tb.top + FLOOR - 0.03) / 2, z, table);
    foot(table, x, z, FLOOR + 0.06);
  }
  rbox(tb.w - 0.1, 0.03, tb.d - 0.1, 0.004, paintedWhite, tb.x, FLOOR + 0.2, tb.z, table);
  scene.add(table);

  // ---------- Peana del brazo: acero pintado en blanco, aro cian y placa con la marca ----------
  const pedestal = new Group();
  const pedestalMat = new MeshPhysicalMaterial({ color: '#eceef1', roughness: 0.42, metalness: 0.15, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  rbox(0.96, 0.68, 0.96, 0.05, pedestalMat, 0, FLOOR + 0.34 + 0.012, 0, pedestal);
  rbox(1.04, 0.024, 1.04, 0.008, darkAlu, 0, FLOOR + 0.012, 0, pedestal);
  const ringMat = new MeshStandardMaterial({ color: '#19e3ee', emissive: new Color('#19e3ee'), emissiveIntensity: 0.9, roughness: 0.4 });
  rbox(0.9, 0.016, 0.9, 0.006, ringMat, 0, FLOOR + 0.69, 0, pedestal);
  rbox(0.82, 0.03, 0.82, 0.01, darkAlu, 0, FLOOR + 0.71, 0, pedestal);
  const plateTex = canvasTex(512, (g, sz) => {
    g.fillStyle = '#0a1638'; g.beginPath(); g.roundRect(0, 0, sz, sz, 40); g.fill();
    const k = sz * 0.46 / 292; g.save(); g.translate(sz * 0.27, sz * 0.14); g.scale(k, k);
    g.fillStyle = '#f4f2ee';
    g.beginPath(); g.arc(140, 22, 22, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.roundRect(135, 36, 10, 64, 3); g.fill();
    g.beginPath(); g.roundRect(0, 96, 278, 196, 64); g.fill();
    g.fillStyle = '#0a1638'; g.beginPath(); g.roundRect(38, 154, 201, 76, 38); g.fill();
    g.fillStyle = '#19e3ee'; g.beginPath(); g.roundRect(67, 188, 132, 7, 3.5); g.fill();
    g.beginPath(); g.arc(199, 191.5, 21.5, 0, Math.PI * 2); g.fill();
    g.restore();
    g.font = '600 66px "Outfit Variable", Outfit, sans-serif'; g.textAlign = 'center';
    g.fillStyle = '#f4f2ee'; g.fillText('Robot.logic', sz / 2, sz * 0.84);
  }, true);
  plateTex.wrapS = plateTex.wrapT = ClampToEdgeWrapping;
  const plateMat = new MeshStandardMaterial({ map: plateTex, roughness: 0.45, transparent: true });
  for (const [x, z, ry] of [[0.481, 0, Math.PI / 2], [0, 0.481, 0], [-0.481, 0, -Math.PI / 2], [0, -0.481, Math.PI]] as const) {
    const plate = new Mesh(new PlaneGeometry(0.34, 0.34), plateMat);
    plate.position.set(x, FLOOR + 0.38, z); plate.rotation.y = ry; pedestal.add(plate);
  }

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
      // La peana del modelo se sustituye por una más limpia (abajo).
      if (/^base_(plinth|label|night|accenttext|accent)/.test(m.name) || (m.parent && /^base_(plinth|label|night|accenttext|accent)/.test(m.parent.name))) { m.visible = false; return; }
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
    scene.add(pedestal);
    ready = true;
    dirty = true;
    onReady();
  });

  // ---------- Estado ----------
  let joints: Joints = solve({ yaw: 0, reach: 1.75, height: 1.95 });
  const tmp = new Vector3();
  const yawPick = rad(targetFor(BOX_ON_CONVEYOR).yaw);
  let ipadState = 'off';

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
    sets[choice].forEach((o, i) => {
      o.position.lerpVectors(slots[i], lifted[i], k);
      o.scale.setScalar(MathUtils.lerp(1, 1.55, k));
    });
    // Dispositivos: iPad que se enciende, libro que sale de la estantería, vídeo y paso del portátil.
    ipadMat.emissiveIntensity = s.ipad ?? 0;
    if ((s.ipad ?? 0) > 0.02 && ipadState !== 'on') { ipadState = 'on'; drawDevice(ipadScr.g, 'ipad-on', 0, base, () => { ipadScr.t.needsUpdate = true; dirty = true; }); ipadScr.t.needsUpdate = true; }
    books.forEach((bk, i) => { const out = Math.max(0, 1 - Math.abs((s.book ?? -9) - i)); bk.position.z = bk.userData.z + 0.09 * out; });
    setVideo(s.video ?? 'cinematica', !!s.playing);
    setStep(s.step ?? 0);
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
    camera.updateMatrixWorld();
    const down = camera.up.clone().multiplyScalar(-1);
    return sets[choice].map(it => {
      const v = new Vector3();
      it.getWorldPosition(v);
      v.addScaledVector(down, 0.11 * it.scale.x);
      v.project(camera);
      return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight };
    });
  }

  /** Rectángulo en pantalla (px) de una pantalla o lomo, para encajar encima su contenido HTML. */
  function screenRect(name: string) {
    camera.updateMatrixWorld();
    const f = frames[name];
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const v = new Vector3(sx * f.w / 2, sy * f.h / 2, 0);
      f.mesh.localToWorld(v);
      v.project(camera);
      return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight };
    });
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }
  /** Marco de una pantalla en el mundo: centro, normal hacia fuera y vertical. */
  function frame(name: string) {
    const f = frames[name];
    f.mesh.updateWorldMatrix(true, false);
    const center = new Vector3().setFromMatrixPosition(f.mesh.matrixWorld);
    const q = f.mesh.getWorldQuaternion(new Quaternion());
    return { center, normal: new Vector3(0, 0, 1).applyQuaternion(q), up: new Vector3(0, 1, 0).applyQuaternion(q), w: f.w, h: f.h };
  }

  return { apply, render, resize, itemScreenPoints, screenRect, frame, setChoice, get joints() { return joints; } };
}
