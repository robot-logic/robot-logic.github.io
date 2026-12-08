// Recorrido de la portada: cada bloque del texto fija un estado de la célula y el scroll interpola entre ellos.
import { MathUtils, Vector3 } from 'three';
import {
  BOX_ON_CONVEYOR, BOX_ON_TABLE, createCell, targetFor, type ArmTarget, type BoxMode, type CellState,
} from './cell';

interface Stop { cam: [number, number, number]; look: [number, number, number]; arm: ArmTarget; box?: BoxMode; open?: number; up?: [number, number, number] }

const above = (p: Vector3, dy: number) => targetFor({ x: p.x, y: p.y + dy, z: p.z });
const REST: ArmTarget = { yaw: 15, reach: 1.75, height: 1.85 };
const PARK: ArmTarget = { yaw: -45, reach: 1.6, height: 2.0 }; // apartado de la mesa para ver la caja
// En la mesa la caja queda girada lo mismo que ha girado el brazo; la vista cenital se alinea con ella.
const tableTurn = MathUtils.degToRad(targetFor(BOX_ON_TABLE).yaw - targetFor(BOX_ON_CONVEYOR).yaw);
// Vertical de la cámara cenital: con pantalla apaisada el lado largo de la caja queda horizontal; en vertical, de pie.
const boxUpWide: [number, number, number] = [Math.sin(tableTurn), 0, Math.cos(tableTurn)];
const boxUpTall: [number, number, number] = [Math.cos(tableTurn), 0, -Math.sin(tableTurn)];
const T = BOX_ON_TABLE;

function topDown(aspect: number): Stop {
  // Altura para que el interior de la caja (0,92 × 0,68 m) llene el 86 % de la pantalla.
  const tall = aspect < 1;
  const fov = tall ? MathUtils.clamp(34 / Math.pow(aspect, 0.75), 34, 62) : 34;
  const vis = 2 * Math.tan(MathUtils.degToRad(fov / 2));
  const [long, short] = [0.92 / 0.86, 0.68 / 0.86];
  const [sw, sh] = tall ? [short, long] : [long, short];
  const dist = Math.max(sh / vis, sw / (vis * aspect)) + 0.18;
  return { cam: [T.x, T.y - 0.18 + dist, T.z + 0.0005], look: [T.x, T.y - 0.6, T.z], arm: PARK, box: 'table', open: 1, up: tall ? boxUpTall : boxUpWide };
}

const STOPS: Record<string, Stop> = {
  portada: { cam: [8.6, 5.0, 9.6], look: [-1.0, -0.7, 1.2], arm: { yaw: 20, reach: 1.8, height: 1.55 } },
  estudio: { cam: [5.4, 2.5, 5.8], look: [0.5, 1.45, 0], arm: { yaw: -12, reach: 1.95, height: 1.9 } },
  pregunta: { cam: [3.9, 2.1, 5.4], look: [0.7, 1.55, 0], arm: { yaw: 0, reach: 1.75, height: 1.95 } },
  eje1: { cam: [3.0, 4.6, 4.4], look: [0.3, 1.1, -0.2], arm: { yaw: 62, reach: 1.75, height: 1.95 } },
  eje23: { cam: [1.0, 1.7, 6.6], look: [1.0, 1.45, 0], arm: { yaw: 0, reach: 2.35, height: 0.95 } },
  eje5: { cam: [2.6, 2.7, 2.7], look: [1.45, 2.3, 0], arm: { yaw: 0, reach: 1.45, height: 2.3 } },
  servicios: { cam: [7.0, 3.4, 6.6], look: [0.6, 0.9, 0.2], arm: REST },
  apps: { cam: [5.2, 2.2, 4.6], look: [2.1, 0.9, 0.4], arm: above(BOX_ON_CONVEYOR, 0.75) },
  claude: { cam: [-1.2, 1.5, 3.6], look: [0.6, 1.2, 0.2], arm: { yaw: -70, reach: 1.7, height: 2.1 } },
  marketing: { cam: [3.3, 0.95, 4.9], look: [0.45, 1.85, 0], arm: { yaw: 28, reach: 2.2, height: 2.55 } },
  proyectos: { cam: [5.6, 3.3, 5.2], look: [1.7, 1.0, 0.3], arm: above(BOX_ON_CONVEYOR, 0.6) },
  coger: { cam: [5.0, 2.4, 4.4], look: [2.0, 1.0, 0.8], arm: targetFor(BOX_ON_CONVEYOR), box: 'held' },
  subir: { cam: [4.8, 2.9, 3.6], look: [1.8, 1.2, 0.4], arm: above(BOX_ON_CONVEYOR, 0.75), box: 'held' },
  llevar: { cam: [3.9, 3.5, 1.4], look: [0.6, 1.0, -1.6], arm: above(T, 0.8), box: 'held' },
  dejar: { cam: [2.9, 3.2, 0.2], look: [0.4, 0.8, -1.9], arm: targetFor(T), box: 'table' },
  retirar: { cam: [2.3, 2.5, -3.6], look: [T.x, 0.7, T.z], arm: PARK, box: 'table' },
  dentro: topDown(16 / 9),
  dentro2: topDown(16 / 9),
  proceso: { cam: [0.45, 12.5, 0.9], look: [0.4, 0, -0.1], arm: PARK, box: 'table' },
  equipo: { cam: [8.2, 3.2, 8.8], look: [0.4, 1.1, -0.2], arm: { yaw: -20, reach: 1.95, height: 1.5 }, box: 'table' },
};

const v3 = (a: [number, number, number]) => new Vector3(...a);
const ease = (t: number) => t * t * (3 - 2 * t);
const lerpArm = (a: ArmTarget, b: ArmTarget, t: number): ArmTarget => ({
  yaw: MathUtils.lerp(a.yaw, b.yaw, t), reach: MathUtils.lerp(a.reach, b.reach, t), height: MathUtils.lerp(a.height, b.height, t),
});

export function startStory(opts: { canvas: HTMLCanvasElement; modelUrl: string; onReady: () => void }) {
  const cell = createCell(opts.canvas, opts.modelUrl, () => { opts.onReady(); measure(); tick(); });
  const blocks = [...document.querySelectorAll<HTMLElement>('[data-stop]')].filter(el => STOPS[el.dataset.stop!]);
  const joints = document.querySelector<HTMLElement>('[data-joints]');
  const jointCells = joints ? Object.fromEntries([...joints.querySelectorAll<HTMLElement>('[data-j]')].map(el => [el.dataset.j!, el])) : {};
  const boxContent = document.querySelector<HTMLElement>('[data-box-content]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let anchors: { y: number; stop: Stop; name: string }[] = [];
  function measure() {
    const aspect = innerWidth / Math.max(1, innerHeight);
    // En vertical la célula se centra encima del nombre.
    STOPS.portada.look = aspect < 1 ? [0.7, -1.4, 0.2] : [-1.0, -0.7, 1.2];
    STOPS.dentro = topDown(aspect);
    STOPS.dentro2 = topDown(aspect);
    anchors = blocks.map(el => {
      const r = el.getBoundingClientRect();
      return { y: r.top + scrollY + r.height / 2 - innerHeight / 2, stop: STOPS[el.dataset.stop!], name: el.dataset.stop! };
    }).sort((a, b) => a.y - b.y);
  }

  function stateAt(y: number): { s: CellState; name: string; t: number } {
    if (!anchors.length) measure();
    let i = 0;
    while (i < anchors.length - 1 && y > anchors[i + 1].y) i++;
    const a = anchors[i], b = anchors[Math.min(i + 1, anchors.length - 1)];
    const raw = b.y === a.y ? 0 : MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1);
    const t = ease(raw);
    const up = v3(a.stop.up ?? [0, 1, 0]).lerp(v3(b.stop.up ?? [0, 1, 0]), t).normalize();
    return {
      name: raw < 0.5 ? a.name : b.name,
      t: raw,
      s: {
        cam: v3(a.stop.cam).lerp(v3(b.stop.cam), t),
        look: v3(a.stop.look).lerp(v3(b.stop.look), t),
        arm: lerpArm(a.stop.arm, b.stop.arm, t),
        // El modo de la caja vale desde su parada hasta la siguiente: así se coge y se deja sin saltos.
        box: y < a.y ? 'conveyor' : (a.stop.box ?? 'conveyor'),
        open: MathUtils.lerp(a.stop.open ?? 0, b.stop.open ?? 0, t),
        up,
      },
    };
  }

  let shown = -1, raf = 0;
  const fmt = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function frame() {
    raf = 0;
    const target = scrollY;
    shown = shown < 0 || reduce ? target : shown + (target - shown) * 0.16;
    if (Math.abs(target - shown) < 0.5) shown = target;
    const { s, name } = stateAt(shown);
    const j = cell.apply(s);
    // Ángulos en directo durante la explicación de la cinemática.
    const ikNames = ['pregunta', 'eje1', 'eje23', 'eje5'];
    const inIk = ikNames.includes(name);
    if (joints) {
      joints.classList.toggle('is-on', inIk);
      (['a1', 'a2', 'a3', 'a5'] as const).forEach(k => { if (jointCells[k]) jointCells[k].textContent = `${fmt(j[k])}°`; });
      joints.dataset.focus = name;
    }
    // Los proyectos aparecen dentro de la caja cuando la cámara ya mira desde arriba.
    if (boxContent) {
      const o = MathUtils.clamp((s.open - 0.6) / 0.4, 0, 1);
      boxContent.style.opacity = String(o);
      boxContent.style.visibility = o > 0.01 ? 'visible' : 'hidden';
      if (o > 0.01) {
        const r = cell.boxScreenRect();
        boxContent.style.transform = `translate(${r.left}px, ${r.top}px)`;
        boxContent.style.width = `${r.width}px`;
        boxContent.style.height = `${r.height}px`;
      }
    }
    cell.render();
    if (shown !== target) raf = requestAnimationFrame(frame);
  }
  function tick() { if (!raf) raf = requestAnimationFrame(frame); }

  addEventListener('scroll', tick, { passive: true });
  addEventListener('resize', () => { measure(); cell.resize(); tick(); });
  new ResizeObserver(() => { measure(); tick(); }).observe(document.body);
  measure();
  tick();
  return cell;
}
