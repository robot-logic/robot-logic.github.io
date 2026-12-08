// Brazo de la portada, articulado en el navegador.
// Se le da un punto para la pinza y calcula los ángulos de los ejes (cinemática inversa en el plano del brazo).
import {
  ACESFilmicToneMapping, AmbientLight, CircleGeometry, Color, DirectionalLight, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster,
  Scene, SphereGeometry, Fog, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, Plane, MathUtils,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Geometría del brazo, en metros, medida sobre el modelo CAD (eje z hacia arriba).
const A2 = { r: 0.33, z: 1.33 };
const L2 = 1.39;
const L3 = Math.hypot(1.42, 0.06);
const PHI3 = Math.atan2(0.06, 1.42);
const TOOL = 0.83; // de la muñeca (A5) a la base de la pinza
const deg = MathUtils.radToDeg;
const rad = MathUtils.degToRad;

export interface Target { yaw: number; reach: number; height: number } // grados, metros, metros
export interface Joints { a1: number; a2: number; a3: number; a5: number } // grados
export const LIMITS = { yaw: [-75, 75], reach: [1.0, 2.55], height: [0.75, 3.1] } as const;

export function solve(t: Target): Joints & { reachable: boolean } {
  const wr = t.reach, wz = t.height + TOOL;
  let dx = wr - A2.r, dz = wz - A2.z;
  let d = Math.hypot(dx, dz);
  const dMax = L2 + L3 - 0.005, dMin = Math.abs(L2 - L3) + 0.25;
  const reachable = d <= dMax && d >= dMin;
  if (!reachable) { const k = MathUtils.clamp(d, dMin, dMax) / d; dx *= k; dz *= k; d = Math.hypot(dx, dz); }
  const gamma = Math.atan2(dz, dx);
  const A = Math.acos(MathUtils.clamp((L2 * L2 + d * d - L3 * L3) / (2 * L2 * d), -1, 1));
  const alpha = gamma + A; // ángulo del brazo inferior sobre la horizontal (codo arriba)
  const e = { r: A2.r + L2 * Math.cos(alpha), z: A2.z + L2 * Math.sin(alpha) };
  const beta = Math.atan2(A2.z + dz - e.z, A2.r + dx - e.r);
  const a2 = Math.PI / 2 - alpha;
  const a3 = PHI3 - a2 - beta;
  return { a1: t.yaw, a2: deg(a2), a3: deg(a3), a5: -deg(a2 + a3), reachable };
}

interface Options {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  onJoints: (j: Joints & { reachable: boolean }) => void;
  onTarget: (t: Target) => void;
  onReady: () => void;
  onError: (e: unknown) => void;
}

export function createArmLab(o: Options) {
  const renderer = new WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;

  const night = new Color('#010520');
  const scene = new Scene();
  scene.background = night;
  scene.fog = new Fog(night, 7.5, 15);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new PerspectiveCamera(28, 2, 0.1, 100);

  const key = new DirectionalLight(0xfff4ea, 2.6);
  key.position.set(-4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3, right: 4, top: 4, bottom: -2, near: 1, far: 20 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const rim = new DirectionalLight(0x40d8ff, 2.2);
  rim.position.set(3.5, 3.2, -5.5);
  scene.add(key, rim, new AmbientLight(0x6f86c8, 0.35));

  const floor = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ color: '#01030f', roughness: 0.85, metalness: 0, envMapIntensity: 0.05 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.097;
  floor.receiveShadow = true;
  scene.add(floor);

  // Punto objetivo: una esfera cian y su marca en el suelo.
  const cyan = new Color('#19e3ee');
  const marker = new Group();
  const ball = new Mesh(new SphereGeometry(0.07, 32, 16), new MeshStandardMaterial({ color: cyan, emissive: cyan, emissiveIntensity: 1.4, roughness: 0.3 }));
  const spot = new Mesh(new CircleGeometry(0.16, 40), new MeshBasicMaterial({ color: cyan, transparent: true, opacity: 0.35, depthWrite: false }));
  spot.rotation.x = -Math.PI / 2;
  marker.add(ball);
  scene.add(marker, spot);

  const links: Record<string, Object3D> = {};
  let ready = false;

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(o.modelUrl, gltf => {
    const root = gltf.scene;
    root.traverse(obj => {
      if (['link1', 'link2', 'link3', 'wrist'].includes(obj.name)) links[obj.name] = obj;
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const m = mesh.material as MeshStandardMaterial;
      const role = m.name.split('.')[0];
      const set = (hex: string, rough: number, metal = 0) => { m.color.set(hex); m.roughness = rough; m.metalness = metal; };
      if (role === 'shell') set('#e9e4dc', 0.36);
      else if (role === 'dark') set('#0b0d14', 0.5, 0.1);
      else if (role === 'metal') set('#8f97a3', 0.32, 0.85);
      else if (role === 'plinth') set('#0a1638', 0.55, 0.05);
      else if (role === 'night') set('#010520', 0.35);
      else if (role === 'label') set('#f8f4f1', 0.5);
      else if (role === 'accent' || role === 'accenttext') {
        set('#19e3ee', 0.35);
        m.emissive = new Color('#19e3ee');
        m.emissiveIntensity = role === 'accent' ? 1.6 : 0.5;
      }
    });
    scene.add(root);
    ready = true;
    resize();
    apply(true);
    o.onReady();
  }, undefined, o.onError);

  // Estado: objetivo deseado y objetivo actual, que lo sigue con un muelle amortiguado.
  const want: Target = { yaw: 25, reach: 1.9, height: 1.7 };
  const now: Target = { ...want };
  const vel = { yaw: 0, reach: 0, height: 0 };
  let joints = solve(now);

  function toWorld(t: Target) {
    // Del objetivo (giro, alcance, altura) a coordenadas de three.js (y hacia arriba).
    const a = rad(t.yaw);
    return new Vector3(t.reach * Math.cos(a), t.height, -t.reach * Math.sin(a));
  }

  function apply(force = false) {
    joints = solve(now);
    if (ready) {
      links.link1.rotation.y = rad(joints.a1);
      links.link2.rotation.z = -rad(joints.a2);
      links.link3.rotation.z = -rad(joints.a3);
      links.wrist.rotation.z = -rad(joints.a5);
    }
    const p = toWorld(now);
    marker.position.copy(p);
    spot.position.set(p.x, -0.09, p.z);
    if (force) o.onJoints(joints);
  }

  // Cámara: encuadre que deja entero el brazo y su zona de trabajo.
  function resize() {
    const w = o.canvas.clientWidth, h = o.canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const look = new Vector3(0.55, 1.4, -0.2);
    const dir = new Vector3(0.62, 0.16, 0.78).normalize();
    const vFov = rad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const radius = 1.85;
    const dist = Math.max(radius / Math.sin(vFov / 2), radius / Math.sin(hFov / 2)) * 0.98;
    camera.position.copy(look).addScaledVector(dir, dist);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    dirty = true;
  }

  let dirty = true, visible = false, raf = 0, last = 0;
  function frame(t: number) {
    raf = 0;
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    let moving = false;
    // Muelle crítico: rápido al empezar, suave al llegar.
    const k = 60, c = 2 * Math.sqrt(k);
    (['yaw', 'reach', 'height'] as const).forEach(axis => {
      const x = now[axis] - want[axis];
      vel[axis] += (-k * x - c * vel[axis]) * dt;
      now[axis] += vel[axis] * dt;
      if (Math.abs(x) > 1e-4 || Math.abs(vel[axis]) > 1e-4) moving = true;
    });
    if (moving) { apply(); o.onJoints(joints); dirty = true; }
    if (idle && visible) { idleStep(t); }
    if (dirty && ready) { renderer.render(scene, camera); dirty = false; }
    if (visible && (moving || idle || dirty)) raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (!visible || raf) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  // Recorrido de demostración mientras nadie toca: coger y dejar una pieza.
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let idle = !reduce;
  let idleT0 = 0;
  const path: Target[] = [
    { yaw: 30, reach: 1.95, height: 1.6 }, { yaw: 30, reach: 1.95, height: 0.95 }, { yaw: 30, reach: 1.95, height: 1.75 },
    { yaw: -35, reach: 1.7, height: 1.75 }, { yaw: -35, reach: 1.7, height: 1.05 }, { yaw: -35, reach: 1.7, height: 1.8 },
  ];
  function idleStep(t: number) {
    if (!idleT0) idleT0 = t;
    const step = Math.floor((t - idleT0) / 1600) % path.length;
    const p = path[step];
    if (want.yaw !== p.yaw || want.reach !== p.reach || want.height !== p.height) {
      Object.assign(want, p);
      o.onTarget({ ...want });
    }
  }

  function setTarget(t: Partial<Target>, user = true) {
    if (user) idle = false;
    want.yaw = MathUtils.clamp(t.yaw ?? want.yaw, LIMITS.yaw[0], LIMITS.yaw[1]);
    want.reach = MathUtils.clamp(t.reach ?? want.reach, LIMITS.reach[0], LIMITS.reach[1]);
    want.height = MathUtils.clamp(t.height ?? want.height, LIMITS.height[0], LIMITS.height[1]);
    o.onTarget({ ...want });
    kick();
  }

  // Arrastrar la esfera (o cualquier punto de la escena) con el ratón o el dedo.
  const ray = new Raycaster();
  const ndc = new Vector2();
  const hit = new Vector3();
  let dragging = false;
  function pointerTo(e: PointerEvent) {
    const r = o.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // Plano vertical que contiene el eje del robot y la dirección actual del brazo.
    const a = rad(now.yaw);
    const normal = new Vector3(Math.sin(a), 0, Math.cos(a));
    const camSide = new Vector3().subVectors(camera.position, new Vector3(0, 0, 0)).setY(0).normalize();
    // Si el plano del brazo queda casi de canto a la cámara, se usa el plano frontal a la cámara.
    const plane = Math.abs(normal.dot(camSide)) > 0.35 ? new Plane(normal, 0) : new Plane(camSide, -0.6);
    if (!ray.ray.intersectPlane(plane, hit)) return;
    const yaw = deg(Math.atan2(-hit.z, hit.x));
    setTarget({ yaw, reach: Math.hypot(hit.x, hit.z), height: hit.y });
  }
  o.canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    dragging = true;
    o.canvas.setPointerCapture(e.pointerId);
    pointerTo(e);
  });
  o.canvas.addEventListener('pointermove', e => { if (dragging) pointerTo(e); });
  const end = () => { dragging = false; };
  o.canvas.addEventListener('pointerup', end);
  o.canvas.addEventListener('pointercancel', end);

  const ro = new ResizeObserver(() => { resize(); kick(); });
  ro.observe(o.canvas);
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { dirty = true; kick(); }
  });
  io.observe(o.canvas);

  return {
    setTarget,
    get target() { return { ...want }; },
    resume() { if (!reduce) { idle = true; idleT0 = 0; kick(); } },
  };
}
