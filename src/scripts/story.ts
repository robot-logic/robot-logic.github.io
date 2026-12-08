// Recorrido de la introducción en 3D: cada bloque fija un estado de la escena y el scroll interpola entre ellos.
import { MathUtils, Vector3 } from 'three';
import { BOX_ON_CONVEYOR, BOX_ON_TABLE, LAYOUT, SCREEN, createCell, targetFor, type ArmTarget, type BoxMode, type CellState } from './cell';
import type { ScreenName } from './screens';

type V = [number, number, number];
interface Stop { cam: V; look: V; arm: ArmTarget; box?: BoxMode; open?: number; up?: V; screen?: ScreenName }

const D = LAYOUT.desk, S = SCREEN.center, T = BOX_ON_TABLE;
const above = (p: Vector3, dy: number) => targetFor({ x: p.x, y: p.y + dy, z: p.z });
const REST: ArmTarget = { yaw: 15, reach: 1.75, height: 1.85 };
const PARK: ArmTarget = { yaw: -45, reach: 1.6, height: 2.0 };
const tableTurn = MathUtils.degToRad(targetFor(BOX_ON_TABLE).yaw - targetFor(BOX_ON_CONVEYOR).yaw);
const fovFor = (aspect: number) => aspect < 1 ? MathUtils.clamp(34 / Math.pow(aspect, 0.75), 34, 62) : 34;

function stops(aspect: number): Record<string, Stop> {
  const tall = aspect < 1;
  const vis = 2 * Math.tan(MathUtils.degToRad(fovFor(aspect) / 2));
  // Portada: la pantalla del monitor llena la vista.
  const cover = Math.min(SCREEN.h / vis, SCREEN.w / (vis * aspect)) * 0.97;
  const fit = Math.max(SCREEN.h / vis, SCREEN.w / (vis * aspect)) * 1.25;
  const inicio: Stop = { cam: [S.x, S.y, S.z + (tall ? fit : cover)], look: [S.x, S.y, S.z], arm: REST, screen: 'hero' };
  // Servicios: el escritorio a la derecha y el texto a la izquierda (en vertical, la pantalla arriba y el texto abajo).
  const desk = (screen: ScreenName): Stop => tall
    ? { cam: [S.x, S.y - 0.05, S.z + fit * 1.05], look: [S.x, S.y - 0.22, S.z], arm: REST, screen }
    : { cam: [S.x - 0.2, S.y + 0.08, S.z + 1.5], look: [S.x - 0.3, S.y - 0.02, S.z], arm: REST, screen };
  // Vista cenital de la caja, alineada con ella y con su interior llenando la pantalla.
  const [long, short] = [0.92 / 0.82, 0.68 / 0.82];
  const [sw, sh] = tall ? [short, long] : [long, short];
  const dist = Math.max(sh / vis, sw / (vis * aspect)) + 0.18;
  const up: V = tall ? [Math.cos(tableTurn), 0, -Math.sin(tableTurn)] : [Math.sin(tableTurn), 0, Math.cos(tableTurn)];
  const dentro: Stop = { cam: [T.x, T.y - 0.18 + dist, T.z + 0.0005], look: [T.x, T.y - 0.6, T.z], arm: PARK, box: 'table', open: 1, up };
  const O = (cam: V, look: V, screen: ScreenName = 'hero'): Stop => ({ cam, look, arm: REST, screen });
  return {
    inicio,
    escritorio: { cam: [D.x + 0.55, D.top + 0.8, D.z + 2.5], look: [D.x, D.top + 0.22, D.z - 0.1], arm: REST, screen: 'hero' },
    // Recorrido por la oficina mientras pasa el contenido.
    'tour-hero': O([-2.4, 1.55, 4.7], [-4.6, 1.0, 1.3]),
    'tour-problema': O([-6.0, 1.45, 4.3], [-4.1, 1.0, 1.1], 'apps'),
    'tour-servicios': O([-3.5, 1.25, 3.1], [-4.4, 1.0, 1.4], 'claude'),
    'tour-videos': O([-6.4, 1.8, -2.2], [-3.2, 1.2, 0.8], 'marketing'),
    'tour-proyectos': O([-0.6, 1.9, 5.4], [-3.2, 1.2, -2.4], 'marketing'),
    'tour-proceso': O([-4.0, 3.9, 5.6], [-3.6, 0.3, -0.4], 'apps'),
    'tour-equipo': O([-2.6, 1.35, 3.6], [-5.2, 1.3, -2.6], 'hero'),
    'tour-contacto': O([-1.4, 2.0, 5.4], [0.4, 1.2, -0.6], 'hero'),
    giro: { cam: [5.6, 3.3, 5.2], look: [1.7, 1.0, 0.3], arm: above(BOX_ON_CONVEYOR, 0.6) },
    coger: { cam: [5.0, 2.4, 4.4], look: [2.0, 1.0, 0.8], arm: targetFor(BOX_ON_CONVEYOR), box: 'held' },
    subir: { cam: [4.8, 2.9, 3.6], look: [1.8, 1.2, 0.4], arm: above(BOX_ON_CONVEYOR, 0.75), box: 'held' },
    llevar: { cam: [3.9, 3.5, 1.4], look: [0.6, 1.0, -1.6], arm: above(T, 0.8), box: 'held' },
    dejar: { cam: [2.9, 3.2, 0.2], look: [0.4, 0.8, -1.9], arm: targetFor(T), box: 'table' },
    retirar: { cam: [2.3, 2.5, -3.6], look: [T.x, 0.7, T.z], arm: PARK, box: 'table' },
    dentro,
    presentar: { ...dentro, open: 2 },
    presentar2: { ...dentro, open: 2 },
  };
}

const v3 = (a: V) => new Vector3(...a);
const ease = (t: number) => t * t * (3 - 2 * t);
const lerpArm = (a: ArmTarget, b: ArmTarget, t: number): ArmTarget => ({
  yaw: MathUtils.lerp(a.yaw, b.yaw, t), reach: MathUtils.lerp(a.reach, b.reach, t), height: MathUtils.lerp(a.height, b.height, t),
});

export function startStory(opts: { canvas: HTMLCanvasElement; base: string; onReady: () => void }) {
  const cell = createCell(opts.canvas, opts.base, () => { opts.onReady(); measure(); tick(); });
  const blocks = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
  const hero = document.querySelector<HTMLElement>('[data-intro-hero]');
  const labels = [...document.querySelectorAll<HTMLElement>('[data-item]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let STOPS = stops(innerWidth / innerHeight);
  let anchors: { y: number; stop: Stop; name: string }[] = [];

  function measure() {
    STOPS = stops(innerWidth / Math.max(1, innerHeight));
    anchors = blocks.filter(el => STOPS[el.dataset.stop!]).map(el => {
      const r = el.getBoundingClientRect();
      return { y: r.top + scrollY + r.height / 2 - innerHeight / 2, stop: STOPS[el.dataset.stop!], name: el.dataset.stop! };
    }).sort((a, b) => a.y - b.y);
    if (anchors.length) anchors[0].y = Math.min(anchors[0].y, 0);
  }

  function stateAt(y: number) {
    let i = 0;
    while (i < anchors.length - 1 && y > anchors[i + 1].y) i++;
    const a = anchors[i], b = anchors[Math.min(i + 1, anchors.length - 1)];
    const raw = b.y === a.y ? 0 : MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1);
    const t = ease(raw);
    const s: CellState = {
      cam: v3(a.stop.cam).lerp(v3(b.stop.cam), t),
      look: v3(a.stop.look).lerp(v3(b.stop.look), t),
      arm: lerpArm(a.stop.arm, b.stop.arm, t),
      box: y < a.y ? 'conveyor' : (a.stop.box ?? 'conveyor'),
      open: MathUtils.lerp(a.stop.open ?? 0, b.stop.open ?? 0, t),
      up: v3(a.stop.up ?? [0, 1, 0]).lerp(v3(b.stop.up ?? [0, 1, 0]), t).normalize(),
      screen: (raw < 0.5 ? a.stop.screen : b.stop.screen) ?? a.stop.screen ?? 'hero',
    };
    return { s, first: a.name === 'inicio' ? raw : 1 };
  }

  let shown = -1, raf = 0;
  function frame() {
    raf = 0;
    if (!anchors.length) measure();
    const target = scrollY;
    shown = shown < 0 || reduce ? target : shown + (target - shown) * 0.16;
    if (Math.abs(target - shown) < 0.5) shown = target;
    const { s, first } = stateAt(shown);
    cell.apply(s);
    // La portada en HTML se funde con la pantalla del monitor cuando la cámara empieza a alejarse.
    if (hero) {
      const o = 1 - MathUtils.clamp((first - 0.03) / 0.25, 0, 1);
      hero.style.opacity = String(o);
      hero.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    }
    // Etiquetas de los proyectos sobre cada objeto de la caja.
    const o = MathUtils.clamp((s.open - 1.4) / 0.6, 0, 1);
    const pts = o > 0.01 ? cell.itemScreenPoints() : [];
    labels.forEach((el, i) => {
      el.style.opacity = String(o);
      el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
      if (pts[i]) el.style.transform = `translate(${pts[i].x}px, ${pts[i].y}px) translate(-50%, 0)`;
    });
    cell.render();
    if (shown !== target) raf = requestAnimationFrame(frame);
  }
  function tick() { if (!raf) raf = requestAnimationFrame(frame); }

  addEventListener('scroll', tick, { passive: true });
  addEventListener('resize', () => { measure(); cell.resize(); tick(); });
  new ResizeObserver(() => { measure(); tick(); }).observe(document.body);
  measure();
  tick();
}
