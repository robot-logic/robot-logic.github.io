// Recorrido de la portada. Cada bloque del HTML con data-stop fija un estado de la escena (cámara, brazo,
// dispositivos) y el scroll interpola entre ellos. Los contenidos con data-overlay se muestran cerca de su parada:
// los que llevan data-fit se encajan sobre la pantalla del dispositivo; el resto son tarjetas laterales.
import { MathUtils, Vector3 } from 'three';
import { BOX_ON_CONVEYOR, BOX_ON_TABLE, LAYOUT, SHELF, createCell, targetFor, type ArmTarget, type BoxMode, type CellState } from './cell';
import type { ScreenName } from './screens';

type V = [number, number, number];
interface Stop {
  cam: V; look: V; arm: ArmTarget; box?: BoxMode; open?: number; up?: V; screen?: ScreenName;
  ipad?: number; book?: number; video?: string; playing?: boolean; step?: number;
}

const D = LAYOUT.desk, T = BOX_ON_TABLE;
const above = (p: Vector3, dy: number) => targetFor({ x: p.x, y: p.y + dy, z: p.z });
const REST: ArmTarget = { yaw: 15, reach: 1.75, height: 1.85 };
const PARK: ArmTarget = { yaw: -45, reach: 1.6, height: 2.0 };
const tableTurn = MathUtils.degToRad(targetFor(BOX_ON_TABLE).yaw - targetFor(BOX_ON_CONVEYOR).yaw);
const fovFor = (aspect: number) => aspect < 1 ? MathUtils.clamp(34 / Math.pow(aspect, 0.75), 34, 62) : 34;
const VIDEOS = ['cinematica', 'pid', 'omni', 'antena'];
const v = (x: Vector3): V => [x.x, x.y, x.z];

type Cell = ReturnType<typeof createCell>;

function stops(cell: Cell, aspect: number): Record<string, Stop> {
  const tall = aspect < 1;
  const vis = 2 * Math.tan(MathUtils.degToRad(fovFor(aspect) / 2));
  // Cámara de frente a una pantalla: «fill» es la fracción de la vista que ocupa; «shift» la desplaza a la derecha
  // (en metros) para dejar sitio a una tarjeta a la izquierda.
  // «drop» (fracción de la vista) baja el punto de mira para que el dispositivo quede arriba, sobre la hoja del móvil.
  const facing = (name: string, fill: number, shift = 0, drop = 0): Pick<Stop, 'cam' | 'look'> => {
    const f = cell.frame(name);
    const right = new Vector3().crossVectors(f.up, f.normal).normalize();
    const dist = Math.max(f.h / (vis * fill), f.w / (vis * aspect * fill));
    const look = f.center.clone().addScaledVector(right, -shift).addScaledVector(f.up, -drop * vis * dist);
    return { cam: v(look.clone().addScaledVector(f.normal, dist)), look: v(look) };
  };
  const side = tall ? 0 : 1; // en vertical la tarjeta va abajo, no a un lado
  const mon = cell.frame('monitor');
  const cover = Math.min(mon.h / vis, mon.w / (vis * aspect)) * 0.97;
  const [long, short] = [0.92 / 0.82, 0.68 / 0.82];
  const [sw, sh] = tall ? [short, long] : [long, short];
  const dist = Math.max(sh / vis, sw / (vis * aspect)) + 0.18;
  const up: V = tall ? [Math.cos(tableTurn), 0, -Math.sin(tableTurn)] : [Math.sin(tableTurn), 0, Math.cos(tableTurn)];
  // En pantalla ancha la caja se desplaza a la derecha para dejar sitio a la tarjeta final.
  const right = new Vector3(0, -1, 0).cross(new Vector3(...up)).normalize().multiplyScalar(tall ? 0 : -0.2);
  const dentro: Stop = { cam: [T.x + right.x, T.y - 0.18 + dist * 1.3, T.z + 0.0005 + right.z], look: [T.x + right.x, T.y - 0.6, T.z + right.z], arm: PARK, box: 'table', open: 1, up };
  const s: Record<string, Stop> = {
    inicio: { cam: v(mon.center.clone().addScaledVector(mon.normal, tall ? cover * 1.6 : cover)), look: v(mon.center), arm: REST, screen: 'hero' },
    sala: { cam: [D.x + 1.7, D.top + 1.05, D.z + 2.7], look: [D.x - 0.35, D.top + 0.1, D.z - 0.4], arm: REST, screen: 'hero' },
    ipad: { ...facing('ipad', tall ? 0.92 : 0.74), arm: REST, ipad: 1, screen: 'hero' },
    ipad2: { ...facing('ipad', tall ? 0.92 : 0.74), arm: REST, ipad: 1, screen: 'hero' },
    estanteria: { cam: [SHELF.x + 0.24, 1.75, -1.0], look: tall ? [SHELF.x - 0.36, 1.3, -3.5] : [SHELF.x - 0.76, 1.3, -3.5], arm: REST, screen: 'hero' },
    pregunta: { ...facing('monitor', tall ? 0.95 : 0.84), arm: REST, screen: 'pregunta' },
    giro: { cam: [5.6, 3.3, 5.2], look: [1.7, 1.0, 0.3], arm: above(BOX_ON_CONVEYOR, 0.6), screen: 'pregunta' },
    coger: { cam: [5.0, 2.4, 4.4], look: [2.0, 1.0, 0.8], arm: targetFor(BOX_ON_CONVEYOR), box: 'held' },
    subir: { cam: [4.8, 2.9, 3.6], look: [1.8, 1.2, 0.4], arm: above(BOX_ON_CONVEYOR, 0.75), box: 'held' },
    llevar: { cam: [3.9, 3.5, 1.4], look: [0.6, 1.0, -1.6], arm: above(T, 0.8), box: 'held' },
    dejar: { cam: [2.9, 3.2, 0.2], look: [0.4, 0.8, -1.9], arm: targetFor(T), box: 'table' },
    retirar: { cam: [2.3, 2.5, -3.6], look: [T.x, 0.7, T.z], arm: PARK, box: 'table' },
    dentro,
    presentar: { ...dentro, open: 2 },
    presentar2: { ...dentro, open: 2 },
  };
  [0, 1, 2].forEach(i => {
    const f = cell.frame(`book${i}`);
    const look = f.center.clone().add(new Vector3(side * -0.14, 0, 0.09));
    s[`libro${i}`] = { cam: v(look.clone().add(new Vector3(0.04, 0.06, tall ? 1.2 : 0.8))), look: v(look), arm: REST, book: i, screen: 'hero' };
  });
  VIDEOS.forEach((slug, i) => { s[`movil${i}`] = { ...facing('phone', tall ? 0.55 : 0.72, side * 0.07), arm: REST, video: slug, playing: true, screen: 'hero' }; });
  [0, 1, 2, 3].forEach(i => { s[`paso${i}`] = { ...facing('board', tall ? 0.94 : 0.66, side * 0.4, tall ? 0.24 : 0), arm: REST, step: i, screen: 'hero' }; });
  return s;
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
  const overlays = [...document.querySelectorAll<HTMLElement>('[data-overlay]')];
  const labels = [...document.querySelectorAll<HTMLElement>('[data-item]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let STOPS: Record<string, Stop> = {};
  let anchors: { y: number; stop: Stop; name: string }[] = [];
  let byName: Record<string, number> = {};
  let shown = -1, raf = 0;

  // Elección del servicio en el monitor: cambia el contenido de la caja y el enlace final.
  const choiceButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-choice]')];
  const finals = [...document.querySelectorAll<HTMLElement>('[data-final]')];
  function choose(i: number) {
    cell.setChoice(i);
    choiceButtons.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.choice) === i)));
    finals.forEach(el => { el.hidden = Number(el.dataset.final) !== i; });
    labels.forEach(el => { el.hidden = Number(el.dataset.set) !== i; });
    tick();
  }
  // Hasta que se elige algo, el recorrido acaba en el monitor: el brazo no va a por la caja.
  const after = blocks.filter(el => el.dataset.after !== undefined);
  after.forEach(el => { el.hidden = true; });
  choiceButtons.forEach(b => b.addEventListener('click', () => {
    choose(Number(b.dataset.choice));
    after.forEach(el => { el.hidden = false; });
    measure();
    // Tras elegir, el recorrido sigue solo hasta el brazo.
    const next = anchors.find(a => a.name === 'giro');
    if (next) scrollTo({ top: next.y, behavior: reduce ? 'auto' : 'smooth' });
  }));
  cell.setChoice(0, false);

  function measure() {
    STOPS = stops(cell, innerWidth / Math.max(1, innerHeight));
    anchors = blocks.filter(el => !el.hidden && STOPS[el.dataset.stop!]).map(el => {
      const r = el.getBoundingClientRect();
      return { y: r.top + scrollY + r.height / 2 - innerHeight / 2, stop: STOPS[el.dataset.stop!], name: el.dataset.stop! };
    }).sort((a, b) => a.y - b.y);
    if (anchors.length) anchors[0].y = Math.min(anchors[0].y, 0);
    byName = Object.fromEntries(anchors.map(a => [a.name, a.y]));
    document.documentElement.classList.toggle('is-compact', innerWidth < 760);
  }

  function stateAt(y: number) {
    let i = 0;
    while (i < anchors.length - 1 && y > anchors[i + 1].y) i++;
    const a = anchors[i], b = anchors[Math.min(i + 1, anchors.length - 1)];
    const raw = b.y === a.y ? 0 : MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1);
    const t = ease(raw);
    const near = raw < 0.5 ? a.stop : b.stop;
    const s: CellState = {
      cam: v3(a.stop.cam).lerp(v3(b.stop.cam), t),
      look: v3(a.stop.look).lerp(v3(b.stop.look), t),
      arm: lerpArm(a.stop.arm, b.stop.arm, t),
      box: y < a.y ? 'conveyor' : (a.stop.box ?? 'conveyor'),
      open: MathUtils.lerp(a.stop.open ?? 0, b.stop.open ?? 0, t),
      up: v3(a.stop.up ?? [0, 1, 0]).lerp(v3(b.stop.up ?? [0, 1, 0]), t).normalize(),
      screen: near.screen ?? 'hero',
      ipad: MathUtils.lerp(a.stop.ipad ?? 0, b.stop.ipad ?? 0, t),
      book: MathUtils.lerp(a.stop.book ?? (b.stop.book ?? 0) - 1.5, b.stop.book ?? (a.stop.book ?? 0) + 1.5, t),
      video: near.video ?? 'cinematica',
      playing: !!near.playing,
      step: near.step ?? 0,
    };
    return { s, first: a.name === 'inicio' ? raw : 1, name: raw < 0.5 ? a.name : b.name };
  }

  function frame() {
    raf = 0;
    if (!anchors.length) measure();
    const target = scrollY;
    shown = shown < 0 || reduce ? target : shown + (target - shown) * 0.16;
    if (Math.abs(target - shown) < 0.5) shown = target;
    const { s, first, name } = stateAt(shown);
    cell.apply(s);
    if (hero) {
      const o = 1 - MathUtils.clamp((first - 0.03) / 0.25, 0, 1);
      hero.style.opacity = String(o);
      hero.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    }
    // Contenidos: visibles cerca de su parada; los de pantalla, encajados sobre el dispositivo.
    const compact = innerWidth < 760;
    overlays.forEach(el => {
      const names = el.dataset.overlay!.split(' ');
      // Entre la primera y la última parada del grupo el contenido no se va: solo cambia lo resaltado.
      const ys = names.map(n => byName[n]).filter((y): y is number => y !== undefined);
      const d = ys.length ? Math.max(0, Math.min(...ys) - shown, shown - Math.max(...ys)) : 1e9;
      const o = MathUtils.clamp(1.5 - d / (innerHeight * 0.3), 0, 1);
      el.style.opacity = String(o);
      el.style.visibility = o > 0.02 ? 'visible' : 'hidden';
      if (el.dataset.fit && !compact && o > 0.02) {
        const r = cell.screenRect(el.dataset.fit);
        const bw = el.offsetWidth || 1;
        el.style.transform = `translate(${r.left}px, ${r.top}px) scale(${r.width / bw})`;
      } else if (el.dataset.fit) el.style.transform = '';
      if (el.dataset.track !== undefined) el.dataset.current = String(Math.max(0, names.indexOf(name)));
    });
    const o = MathUtils.clamp((s.open - 1.4) / 0.6, 0, 1);
    const pts = o > 0.01 ? cell.itemScreenPoints() : [];
    labels.forEach(el => {
      const i = Number(el.dataset.item);
      el.style.opacity = String(o);
      el.style.visibility = o > 0.01 && !el.hidden ? 'visible' : 'hidden';
      if (pts[i]) el.style.transform = `translate(${pts[i].x}px, ${pts[i].y}px) translate(-50%, 0)`;
    });
    cell.render();
    // Mientras el móvil reproduce un vídeo, la escena se sigue dibujando.
    if (shown !== target || s.playing) raf = requestAnimationFrame(frame);
  }
  function tick() { if (!raf) raf = requestAnimationFrame(frame); }

  addEventListener('scroll', tick, { passive: true });
  addEventListener('resize', () => { measure(); cell.resize(); tick(); });
  new ResizeObserver(() => { measure(); tick(); }).observe(document.body);
  measure();
  tick();
}
