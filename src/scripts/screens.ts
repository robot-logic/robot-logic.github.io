// Lo que se ve en el monitor del escritorio: la portada y una pantalla por servicio.
// Se dibuja en un canvas que la escena usa como textura. Los datos son ilustrativos.
export const SCREEN_W = 1920;
export const SCREEN_H = 1080;
export type ScreenName = 'hero' | 'apps' | 'claude' | 'marketing' | 'pregunta';
let questionChoice = -1;
export const setQuestionChoice = (i: number) => { questionChoice = i; };

const NAVY = '#0a1638', INK = '#0a1638', MUTED = '#5a6886', CYAN = '#19e3ee', CYAN_D = '#08959f', BG = '#f5f6f8', CARD = '#ffffff', LINE = '#e3e7ee';
const DISPLAY = '"Outfit Variable", Outfit, system-ui, sans-serif';
const BODY = '"Inter Variable", Inter, system-ui, sans-serif';

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = INK, weight = 500, font = BODY) {
  g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
  return g.measureText(s).width;
}
export function drawLogo(g: CanvasRenderingContext2D, x: number, y: number, h: number) {
  // Cabeza del logo (viewBox 278 × 292).
  const k = h / 292;
  g.save(); g.translate(x, y); g.scale(k, k);
  g.fillStyle = NAVY;
  g.beginPath(); g.arc(140, 22, 22, 0, Math.PI * 2); g.fill();
  rr(g, 135, 36, 10, 64, 3, NAVY);
  rr(g, 0, 96, 278, 196, 64, NAVY);
  rr(g, 38, 154, 201, 76, 38, BG);
  rr(g, 67, 188, 132, 7, 3.5, CYAN_D);
  g.fillStyle = CYAN; g.beginPath(); g.arc(199, 191.5, 21.5, 0, Math.PI * 2); g.fill();
  g.restore();
}
function chrome(g: CanvasRenderingContext2D, title: string) {
  g.fillStyle = BG; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  g.fillStyle = CARD; g.fillRect(0, 0, SCREEN_W, 96);
  g.fillStyle = LINE; g.fillRect(0, 96, SCREEN_W, 2);
  drawLogo(g, 48, 24, 50);
  const w = text(g, 'Robot.', 112, 66, 38, NAVY, 650, DISPLAY);
  text(g, 'logic', 112 + w, 66, 38, CYAN_D, 650, DISPLAY);
  text(g, title, 420, 64, 32, MUTED, 500);
}
function arrow(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  g.strokeStyle = CYAN_D; g.lineWidth = 5; g.setLineDash([16, 12]);
  g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2); g.stroke();
  g.setLineDash([]);
  g.fillStyle = CYAN_D; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 22, y2 - 12); g.lineTo(x2 - 22, y2 + 12); g.fill();
}
function pill(g: CanvasRenderingContext2D, s: string, x: number, y: number, bg: string, fg: string) {
  g.font = `600 26px ${BODY}`;
  const w = g.measureText(s).width + 40;
  rr(g, x, y - 34, w, 48, 24, bg);
  text(g, s, x + 20, y, 26, fg, 600);
}

const posters: Record<string, HTMLImageElement> = {};
function poster(base: string, slug: string, done: () => void) {
  if (!posters[slug]) {
    const img = new Image();
    img.onload = done;
    img.src = `${base}/media/videos/${slug}.webp`;
    posters[slug] = img;
  }
  return posters[slug];
}

export function drawScreen(g: CanvasRenderingContext2D, name: ScreenName, base: string, redraw: () => void) {
  const again = () => { drawScreen(g, name, base, () => {}); redraw(); };
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(again);

  if (name === 'pregunta') { drawQuestion(g, questionChoice); return; }
  if (name === 'hero') {
    g.fillStyle = BG; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    drawLogo(g, SCREEN_W / 2 - 150, 150, 320);
    g.font = `650 230px ${DISPLAY}`;
    const w1 = g.measureText('Robot.').width, w2 = g.measureText('logic').width;
    const x = (SCREEN_W - w1 - w2) / 2;
    g.save(); g.translate(0, 0);
    text(g, 'Robot.', x, 740, 230, NAVY, 650, DISPLAY);
    text(g, 'logic', x + w1, 740, 230, CYAN_D, 650, DISPLAY);
    g.restore();
    g.font = `500 46px ${BODY}`;
    const tag = 'Software e ingeniería para pymes';
    text(g, tag, (SCREEN_W - g.measureText(tag).width) / 2, 850, 46, MUTED, 500);
    return;
  }

  if (name === 'apps') {
    chrome(g, 'Pedidos · panel interno');
    text(g, 'Apps y automatización', 80, 200, 64, INK, 650, DISPLAY);
    const sources = ['Correo', 'WhatsApp', 'Hoja de cálculo'];
    sources.forEach((s, i) => {
      const y = 300 + i * 200;
      rr(g, 80, y, 360, 130, 24, CARD);
      text(g, s, 120, y + 80, 38, INK, 600);
      arrow(g, 450, y + 65, 640, 560);
    });
    rr(g, 650, 470, 300, 180, 32, NAVY);
    drawLogo(g, 690, 505, 70);
    text(g, 'Vuestra', 790, 548, 34, '#ffffff', 600);
    text(g, 'app', 790, 592, 34, CYAN, 600);
    arrow(g, 960, 560, 1080, 560);
    rr(g, 1090, 180, 760, 820, 28, CARD);
    text(g, 'Pedidos de hoy', 1140, 260, 40, INK, 650, DISPLAY);
    const rows: [string, string, string, string][] = [
      ['N.º 1042', 'Correo', 'Listo', '#d9f7ea'], ['N.º 1043', 'WhatsApp', 'En curso', '#fff1d6'], ['N.º 1044', 'Hoja', 'Listo', '#d9f7ea'],
      ['N.º 1045', 'Correo', 'Recibido', '#e3ecff'], ['N.º 1046', 'WhatsApp', 'En curso', '#fff1d6'], ['N.º 1047', 'Correo', 'Recibido', '#e3ecff'],
    ];
    rows.forEach(([n, src, st, c], i) => {
      const y = 360 + i * 105;
      g.fillStyle = LINE; g.fillRect(1140, y - 62, 660, 2);
      text(g, n, 1140, y, 32, INK, 600);
      text(g, src, 1360, y, 30, MUTED, 500);
      pill(g, st, 1580, y, c, INK);
    });
    return;
  }

  if (name === 'claude') {
    chrome(g, 'Informe semanal · con Claude');
    text(g, 'Claude para empresas', 80, 200, 64, INK, 650, DISPLAY);
    rr(g, 820, 260, 1020, 130, 30, NAVY);
    text(g, 'Resume los pedidos de la semana y marca los retrasos.', 860, 340, 34, '#ffffff', 500);
    rr(g, 80, 440, 1240, 470, 30, CARD);
    rr(g, 120, 480, 56, 56, 16, CYAN);
    text(g, 'Resumen preparado', 200, 522, 36, INK, 650, DISPLAY);
    const lines = ['Pedidos de la semana agrupados por cliente', 'Retrasos marcados con su causa probable', 'Borrador de correo para cada cliente afectado'];
    lines.forEach((l, i) => {
      g.fillStyle = CYAN_D; g.beginPath(); g.arc(140, 610 + i * 80, 9, 0, Math.PI * 2); g.fill();
      text(g, l, 170, 622 + i * 80, 34, INK, 500);
    });
    rr(g, 120, 820, 470, 64, 32, '#fff1d6');
    text(g, 'Pendiente de revisión del equipo', 150, 863, 28, '#7a4b00', 600);
    rr(g, 1380, 440, 460, 470, 30, CARD);
    text(g, 'Flujo', 1420, 510, 34, INK, 650, DISPLAY);
    ['Datos', 'Claude', 'Revisión', 'Envío'].forEach((s, i) => {
      const y = 560 + i * 85;
      rr(g, 1420, y, 380, 62, 18, i === 1 ? NAVY : BG);
      text(g, s, 1450, y + 42, 30, i === 1 ? '#ffffff' : INK, 600);
    });
    return;
  }

  // Marketing: vídeos del canal y el recorrido hasta la consulta.
  chrome(g, 'Contenidos y medición');
  text(g, 'Marketing digital', 80, 200, 64, INK, 650, DISPLAY);
  const slugs = ['cinematica', 'pid', 'omni', 'antena'];
  slugs.forEach((slug, i) => {
    const x = 80 + i * 250, y = 260, w = 220, h = 390;
    rr(g, x, y, w, h, 22, NAVY);
    const img = poster(base, slug, again);
    if (img.complete && img.naturalWidth) {
      g.save(); g.beginPath(); g.roundRect(x, y, w, h, 22); g.clip(); g.drawImage(img, x, y, w, h); g.restore();
    }
    rr(g, x + 14, y + h - 58, 120, 44, 22, 'rgba(255,255,255,.92)');
    text(g, ['Lun', 'Mié', 'Vie', 'Dom'][i], x + 34, y + h - 26, 26, INK, 600);
  });
  rr(g, 1120, 260, 720, 650, 30, CARD);
  text(g, 'De la visita a la conversación', 1160, 340, 38, INK, 650, DISPLAY);
  [['Visitas', 600], ['Consultas', 380], ['Conversaciones', 220]].forEach(([s, w], i) => {
    const y = 420 + i * 150;
    text(g, s as string, 1160, y, 30, MUTED, 500);
    rr(g, 1160, y + 22, w as number, 64, 18, i === 2 ? CYAN : i === 1 ? '#8fe9ee' : '#d6f6f8');
  });
  text(g, 'Origen de cada consulta: enlace de cada vídeo', 80, 760, 34, MUTED, 500);
  ['TikTok', 'Instagram', 'YouTube'].forEach((s, i) => pill(g, s, 80 + i * 230, 840, '#e3ecff', INK));
}

// Pantallas de los demás dispositivos: iPad, portátil y los objetos de la caja final.
export const STEP_TITLES = ['Nos contáis el proceso', 'Lo dibujamos', 'Primera versión', 'Medimos y ajustamos'];
export function drawDevice(g: CanvasRenderingContext2D, kind: string, index: number, base: string, redraw: () => void) {
  const W = g.canvas.width, H = g.canvas.height, k = W / 1400;
  const again = () => { drawDevice(g, kind, index, base, () => {}); redraw(); };
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(again);
  const T = (s: string, x: number, y: number, size: number, color = INK, weight = 500, font = BODY) => text(g, s, x * k, y * k, size * k, color, weight, font);
  if (kind === 'ipad-off') { g.fillStyle = '#05060a'; g.fillRect(0, 0, W, H); return; }
  if (kind === 'ipad-on') {
    // Pantalla encendida: solo la marca; el texto lo pone la página encima, una sola vez.
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    drawLogo(g, W / 2 - 110 * k, H / 2 - 170 * k, 230 * k);
    g.textAlign = 'center';
    const w1 = g.measureText('').width; void w1;
    g.font = `650 ${72 * k}px ${DISPLAY}`; g.fillStyle = INK;
    const wa = g.measureText('Robot.').width, wb = g.measureText('logic').width;
    g.textAlign = 'left';
    g.fillText('Robot.', W / 2 - (wa + wb) / 2, H / 2 + 160 * k);
    g.fillStyle = CYAN_D; g.fillText('logic', W / 2 - (wa + wb) / 2 + wa, H / 2 + 160 * k);
    return;
  }
  if (kind === 'laptop') {
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    T('De la tarea manual a la herramienta', 80, 120, 52, INK, 650, DISPLAY);
    STEP_TITLES.forEach((s, i) => {
      const x = 80 + i * 320, y = 220, on = i === index, done = i < index;
      rr(g, x * k, y * k, 290 * k, 520 * k, 28 * k, on ? NAVY : CARD);
      g.fillStyle = on ? CYAN : done ? CYAN_D : LINE; g.beginPath(); g.arc((x + 60) * k, (y + 70) * k, 30 * k, 0, Math.PI * 2); g.fill();
      T(String(i + 1), x + 50, y + 84, 36, on ? NAVY : done ? '#ffffff' : MUTED, 650, DISPLAY);
      const words = s.split(' '); let line = '', ly = y + 190;
      words.forEach(w => { if ((line + w).length > 11) { T(line.trim(), x + 30, ly, 40, on ? '#ffffff' : INK, 650, DISPLAY); line = ''; ly += 52; } line += w + ' '; });
      T(line.trim(), x + 30, ly, 40, on ? '#ffffff' : INK, 650, DISPLAY);
    });
    return;
  }
  // Objetos de la caja: pantallas de ejemplo.
  if (kind === 'app-phone') {
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    const s = W / 300;
    rr(g, 0, 0, W, 70 * s, 0, NAVY); text(g, 'Pedidos', 20 * s, 46 * s, 26 * s, '#ffffff', 650, DISPLAY);
    ['N.º 1042', 'N.º 1043', 'N.º 1044', 'N.º 1045', 'N.º 1046'].forEach((n, i) => {
      rr(g, 16 * s, (90 + i * 92) * s, 268 * s, 78 * s, 14 * s, CARD);
      text(g, n, 32 * s, (136 + i * 92) * s, 20 * s, INK, 600);
      rr(g, 190 * s, (112 + i * 92) * s, 78 * s, 32 * s, 16 * s, i % 2 ? '#fff1d6' : '#d9f7ea');
    });
    return;
  }
  if (kind === 'app-panel') {
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    const s = W / 1000;
    text(g, 'Panel del día', 40 * s, 80 * s, 46 * s, INK, 650, DISPLAY);
    [0.5, 0.75, 0.6, 0.9, 0.7, 0.95, 0.8].forEach((v, i) => rr(g, (60 + i * 125) * s, (620 - v * 440) * s, 80 * s, v * 440 * s, 10 * s, i === 5 ? CYAN : '#c9d6ee'));
    return;
  }
  if (kind === 'video-phone') {
    g.fillStyle = NAVY; g.fillRect(0, 0, W, H);
    const img = new Image(); img.onload = () => { g.drawImage(img, 0, 0, W, H); redraw(); }; img.src = `${base}/media/videos/pid.webp`;
    return;
  }
}

export function drawQuestion(g: CanvasRenderingContext2D, choice: number) {
  g.fillStyle = BG; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  text(g, '¿Qué tarea os gustaría que hiciera un robot?', 90, 170, 76, INK, 650, DISPLAY);
  const cards = [['Apps y automatización', 'Aplicaciones internas e integraciones'], ['Claude para empresas', 'Una tarea, un piloto y formación'], ['Marketing digital', 'Contenidos y medición de consultas']];
  cards.forEach(([t, d], i) => {
    const x = 90 + i * 590, on = i === choice;
    rr(g, x, 280, 550, 620, 36, on ? NAVY : CARD);
    text(g, t, x + 50, 520, 50, on ? '#ffffff' : INK, 650, DISPLAY);
    text(g, d, x + 50, 600, 30, on ? '#cfd8ee' : MUTED, 500);
    rr(g, x + 50, 780, 220, 64, 32, on ? CYAN : BG);
    text(g, on ? 'Elegido' : 'Elegir', x + 80, 822, 28, NAVY, 600);
  });
}

// Pizarra blanca con los cuatro pasos escritos a rotulador. El paso actual se rodea y los anteriores se tachan con un ✓.
const MARKER = '"Caveat Variable", "Comic Sans MS", cursive';
export function drawBoard(g: CanvasRenderingContext2D, index: number, redraw: () => void) {
  const W = g.canvas.width, H = g.canvas.height;
  if (document.fonts && !document.fonts.check(`600 80px ${MARKER}`)) {
    document.fonts.load(`600 80px ${MARKER}`).then(() => { drawBoard(g, index, () => {}); redraw(); });
  }
  let seed = 7 + index * 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  // Fondo: blanco con un brillo suave y restos de borrado.
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#fdfdfc'); bg.addColorStop(0.5, '#f7f8f8'); bg.addColorStop(1, '#fcfcfb');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.05; g.fillStyle = '#6a7a90';
  for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(200 + rnd() * 3600 + 1000, 300 + rnd() * 1400 + 300, 260, 60, rnd(), 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  const pen = (color: string, width: number) => { g.strokeStyle = color; g.fillStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; };
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    g.beginPath(); g.moveTo(x1 + rnd() * 4, y1 + rnd() * 4);
    const n = 6;
    for (let i = 1; i <= n; i++) { const t = i / n; g.lineTo(x1 + (x2 - x1) * t + rnd() * 5, y1 + (y2 - y1) * t + rnd() * 5); }
    g.stroke();
  };
  const word = (s: string, x: number, y: number, size: number) => { g.font = `600 ${size}px ${MARKER}`; g.fillText(s, x, y); return g.measureText(s).width; };
  const NAV = '#14224a', TEAL = '#0b8b94', RED = '#c2412d';
  // Título subrayado
  pen(NAV, 6);
  const tw = word('De la tarea manual a la herramienta', 130, 220, 150);
  pen(TEAL, 12); line(130, 268, 130 + tw, 260);
  // Cuatro pasos con flechas
  const titles = [['Nos contáis', 'el proceso'], ['Lo', 'dibujamos'], ['Primera', 'versión'], ['Medimos', 'y ajustamos']];
  const icons = [
    (x: number, y: number) => { line(x, y, x + 140, y); line(x, y + 40, x + 110, y + 40); line(x, y + 80, x + 130, y + 80); },
    (x: number, y: number) => { g.strokeRect(x, y, 60, 50); g.strokeRect(x + 100, y + 60, 60, 50); line(x + 60, y + 25, x + 130, y + 25); line(x + 130, y + 25, x + 130, y + 60); },
    (x: number, y: number) => { g.strokeRect(x + 20, y - 10, 110, 110); line(x + 40, y + 20, x + 110, y + 20); line(x + 40, y + 50, x + 90, y + 50); line(x + 40, y + 80, x + 100, y + 80); },
    (x: number, y: number) => { line(x, y + 100, x + 160, y + 100); line(x, y + 100, x, y - 10); line(x + 10, y + 80, x + 60, y + 50); line(x + 60, y + 50, x + 100, y + 65); line(x + 100, y + 65, x + 150, y + 5); },
  ];
  const colW = (W - 260) / 4;
  titles.forEach(([a, b], i) => {
    const x = 130 + i * colW, y = 460;
    const on = i === index, done = i < index;
    pen(on ? TEAL : NAV, 7);
    g.beginPath(); g.ellipse(x + 70, y, 68 + rnd() * 4, 64 + rnd() * 4, rnd() * 0.3, 0.1, Math.PI * 2.05); g.stroke();
    word(String(i + 1), x + 44, y + 40, 120);
    pen(NAV, 6);
    word(a, x, y + 230, 112); word(b, x, y + 345, 112);
    pen(on ? TEAL : '#596a85', 6); g.save(); g.translate(x + 10, y + 440); g.scale(1.6, 1.6); icons[i](0, 0); g.restore();
    if (i < 3) { pen('#596a85', 6); const ax = x + colW - 150; line(ax, y, ax + 100, y); line(ax + 100, y, ax + 68, y - 30); line(ax + 100, y, ax + 68, y + 30); }
    if (done) { pen(TEAL, 9); line(x + 165, y - 5, x + 195, y + 35); line(x + 195, y + 35, x + 260, y - 55); }
    if (on) {
      // El paso del que se habla, rodeado con rotulador rojo.
      pen(RED, 9);
      g.beginPath();
      const cx = x + colW / 2 - 50, cy = y + 300, rx = colW / 2 - 6, ry = 450;
      for (let t = -0.2; t <= Math.PI * 2 + 0.35; t += 0.08) {
        const px = cx + Math.cos(t) * (rx + rnd() * 10), py = cy + Math.sin(t) * (ry + rnd() * 10);
        t < -0.1 ? g.moveTo(px, py) : g.lineTo(px, py);
      }
      g.stroke();
    }
  });
}
