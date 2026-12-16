// Printed artwork for the machine, drawn into canvases: the playfield sheet, the
// backbox translite, the speaker panel, cabinet side art, the coin-door front,
// the apron cards, inserts, bumper caps and slingshot plastics. No three.js here.
export const C = {
  cyan: 0x22d3ee, magenta: 0xff3df2, violet: 0x8b5cf6, green: 0x4ade80, amber: 0xffb454,
  red: 0xff4d6d, blue: 0x3b82f6, white: 0xffffff, gold: 0xffd166, yellow: 0xffe14a, orange: 0xff8a3d,
};
export const css = (hex, a = 1) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;
export const INK = '#0a0612';
export const F = (px, italic = true) => `${italic ? 'italic ' : ''}900 ${Math.max(4, Math.round(px))}px "Arial Black", "Helvetica Neue", Impact, Arial, sans-serif`;
const SYM = (px) => `900 ${Math.round(px)}px "Arial Unicode MS", "Apple Symbols", "Segoe UI Symbol", Menlo, sans-serif`;

export const CHAT = [
  ['me', 'make it better'], ['bot', "You're absolutely right!"], ['me', 'fix it'], ['me', 'no, fix it properly'],
  ['bot', 'Done! (nothing was done)'], ['me', 'do it again but good'], ['me', 'no bugs please'], ['me', 'who is Jason?'],
];
const ICONS = [['✓', C.green], ['$', C.gold], ['?', C.cyan], ['!', C.red], ['★', C.magenta], ['♥', C.red], ['♪', C.violet], ['+', C.blue], ['☺', C.amber], ['✉', C.cyan]];

// ---------- small drawing kit, in canvas pixels ----------
function label(g, str, x, y, px, fill, { rot = 0, align = 'center', stroke = INK, sw = 0.24, italic = true, font } = {}) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.font = font || F(px, italic);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (stroke) { g.lineWidth = px * sw; g.strokeStyle = stroke; g.strokeText(str, 0, 0); }
  g.fillStyle = fill;
  g.fillText(str, 0, 0);
  g.restore();
}
function appIcon(g, x, y, s, i, rot = 0) {
  const [glyph, col] = ICONS[((i % ICONS.length) + ICONS.length) % ICONS.length];
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const gr = g.createLinearGradient(0, -s / 2, 0, s / 2);
  gr.addColorStop(0, css(col, 1));
  gr.addColorStop(1, css(col, 0.62));
  g.beginPath();
  g.roundRect(-s / 2, -s / 2, s, s, s * 0.24);
  g.fillStyle = '#120a22'; g.fill();
  g.fillStyle = gr; g.fill();
  g.lineWidth = Math.max(2, s * 0.09); g.strokeStyle = INK; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath(); g.roundRect(-s * 0.36, -s * 0.38, s * 0.72, s * 0.22, s * 0.1); g.fill();
  g.font = SYM(s * 0.62);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = s * 0.07;
  g.strokeText(glyph, 0, s * 0.06); g.fillText(glyph, 0, s * 0.06);
  g.restore();
}
function bubble(g, x, y, px, who, str, rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.font = F(px, false);
  const w = g.measureText(str).width + px * 1.3;
  const h = px * 1.9;
  const me = who === 'me';
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, h * 0.45);
  const tx = me ? w * 0.28 : -w * 0.28;
  g.moveTo(tx - px * 0.4, h / 2 - 2); g.lineTo(tx + (me ? px * 0.7 : -px * 0.7), h / 2 + px * 0.75); g.lineTo(tx + px * 0.4, h / 2 - 2);
  g.fillStyle = me ? '#ff5cf4' : '#3fe0f5';
  g.fill();
  g.lineWidth = Math.max(2, px * 0.2); g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke();
  g.beginPath(); g.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, h * 0.4); g.fillStyle = me ? '#ff5cf4' : '#3fe0f5'; g.fill();
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(str, 0, px * 0.06);
  g.restore();
}
function halftone(g, w, h, step, alpha) {
  g.fillStyle = `rgba(255,255,255,${alpha})`;
  for (let y = 0, row = 0; y < h; y += step, row++) {
    const r = step * (0.1 + 0.3 * (1 - y / h));
    for (let x = (row % 2) * step * 0.5; x < w; x += step) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }
}
function retroSun(g, x, y, r, stripes = 6) {
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  const sg = g.createLinearGradient(0, y - r, 0, y + r);
  sg.addColorStop(0, '#ffe14a'); sg.addColorStop(0.5, '#ff8a3d'); sg.addColorStop(1, '#ff3df2');
  g.fillStyle = sg; g.fillRect(x - r, y - r, r * 2, r * 2);
  g.fillStyle = '#1a0838';
  for (let i = 0; i < stripes; i++) { const yy = y + r * (0.1 + i * 0.16); g.fillRect(x - r, yy, r * 2, r * (0.025 + i * 0.016)); }
  g.restore();
  g.beginPath(); g.arc(x, y, r, 0, 7); g.lineWidth = Math.max(3, r * 0.035); g.strokeStyle = INK; g.stroke();
}
// YESBOT: a round, eager robot head with one big eye and a thumbs-up
function yesbot(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.lineJoin = 'round';
  g.strokeStyle = INK; g.lineWidth = r * 0.07;
  g.beginPath(); g.moveTo(0, -r * 0.95); g.lineTo(r * 0.12, -r * 1.45); g.stroke();
  g.beginPath(); g.arc(r * 0.13, -r * 1.52, r * 0.11, 0, 7); g.fillStyle = '#ff3df2'; g.fill(); g.stroke();
  const hg = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  hg.addColorStop(0, '#f4fbff'); hg.addColorStop(0.55, '#8fd8ee'); hg.addColorStop(1, '#2a6f9c');
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = hg; g.fill(); g.stroke();
  for (const sx of [-1, 1]) { g.beginPath(); g.roundRect(sx * r * 1.0 - r * 0.09, -r * 0.22, r * 0.18, r * 0.44, r * 0.06); g.fillStyle = '#5b6b86'; g.fill(); g.stroke(); }
  g.beginPath(); g.arc(0, -r * 0.1, r * 0.52, 0, 7); g.fillStyle = '#0b1020'; g.fill(); g.stroke();
  const eg = g.createRadialGradient(0, -r * 0.1, 0, 0, -r * 0.1, r * 0.4);
  eg.addColorStop(0, '#eaffff'); eg.addColorStop(0.45, '#22d3ee'); eg.addColorStop(1, '#0b5a80');
  g.beginPath(); g.arc(0, -r * 0.1, r * 0.4, 0, 7); g.fillStyle = eg; g.fill();
  g.beginPath(); g.arc(r * 0.04, -r * 0.08, r * 0.15, 0, 7); g.fillStyle = '#05070e'; g.fill();
  g.beginPath(); g.arc(-r * 0.12, -r * 0.24, r * 0.08, 0, 7); g.fillStyle = '#fff'; g.fill();
  g.beginPath(); g.arc(0, r * 0.42, r * 0.36, 0.25, Math.PI - 0.25); g.lineWidth = r * 0.08; g.stroke();
  // thumbs up
  g.translate(r * 1.35, r * 0.45);
  g.lineWidth = r * 0.07;
  g.beginPath(); g.roundRect(-r * 0.28, -r * 0.1, r * 0.56, r * 0.5, r * 0.12); g.fillStyle = '#8fd8ee'; g.fill(); g.stroke();
  g.beginPath(); g.roundRect(-r * 0.3, -r * 0.55, r * 0.24, r * 0.55, r * 0.1); g.fill(); g.stroke();
  g.restore();
}
// the vibe coder asleep in a hammock, laptop on the belly
function sleeper(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = s * 0.06;
  for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * s * 1.25, s * 0.75); g.lineTo(sx * s * 1.05, -s * 0.55); g.stroke(); }
  g.beginPath(); g.moveTo(-s * 1.07, -s * 0.45); g.quadraticCurveTo(0, s * 0.75, s * 1.07, -s * 0.45); g.quadraticCurveTo(0, s * 0.2, -s * 1.07, -s * 0.45);
  g.fillStyle = '#ff5cf4'; g.fill(); g.stroke();
  g.beginPath(); g.ellipse(-s * 0.05, -s * 0.1, s * 0.6, s * 0.2, 0.08, 0, 7); g.fillStyle = '#3b82f6'; g.fill(); g.stroke();
  g.beginPath(); g.arc(-s * 0.72, -s * 0.3, s * 0.2, 0, 7); g.fillStyle = '#ffd9b0'; g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-s * 0.92, -s * 0.36); g.quadraticCurveTo(-s * 0.75, -s * 0.72, -s * 0.52, -s * 0.38); g.fillStyle = '#4ade80'; g.fill(); g.stroke();
  g.beginPath(); g.roundRect(-s * 0.2, -s * 0.52, s * 0.5, s * 0.3, s * 0.04); g.fillStyle = '#dff8ff'; g.fill(); g.stroke();
  g.restore();
  label(g, 'Z', x - s * 0.5, y - s * 0.75, s * 0.26, '#fff');
  label(g, 'Z', x - s * 0.28, y - s * 1.02, s * 0.36, '#fff');
  label(g, 'Z', x + s * 0.02, y - s * 1.36, s * 0.48, '#fff');
}
function stripes(g, w, h, cols, slant = 0.5, band = 46) {
  g.save();
  g.transform(1, 0, -slant, 1, 0, 0);
  for (let x = -h, i = 0; x < w + h * 2; x += band, i++) {
    if (!cols[i % cols.length]) continue;
    g.fillStyle = cols[i % cols.length];
    g.fillRect(x, 0, band, h);
  }
  g.restore();
}
function logo(g, x, y, px, rot = -0.04) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.font = F(px);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = px * 0.3; g.strokeStyle = INK; g.strokeText('SHIP IT!', px * 0.05, px * 0.07);
  g.fillStyle = '#ff3df2'; g.fillText('SHIP IT!', px * 0.06, px * 0.08);
  g.lineWidth = px * 0.2; g.strokeText('SHIP IT!', 0, 0);
  const lg = g.createLinearGradient(0, -px * 0.45, 0, px * 0.45);
  lg.addColorStop(0, '#fffbe0'); lg.addColorStop(0.45, '#ffe14a'); lg.addColorStop(1, '#ff8a3d');
  g.fillStyle = lg; g.fillText('SHIP IT!', 0, 0);
  g.restore();
}

// ---------- the playfield sheet ----------
export function drawPlayfield(g, w, h, { X0, Y1, PX, T, modeArc, dial }) {
  const U = PX;
  const ax = (x) => (x - X0) * U;
  const ay = (y) => (Y1 - y) * U;
  const txt = (str, x, y, size, fill, o = {}) => label(g, str, ax(x), ay(y), size * U, fill, { ...o, rot: -(o.rot || 0) });
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#2c0d58'); bg.addColorStop(0.3, '#141f78'); bg.addColorStop(0.62, '#2f1076'); bg.addColorStop(1, '#0c0424');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // sunburst behind the logo
  g.save();
  g.translate(ax(0), ay(4.5));
  for (let i = 0; i < 32; i++) {
    g.rotate(Math.PI / 16);
    g.fillStyle = i % 2 ? 'rgba(255,61,242,0.2)' : 'rgba(34,211,238,0.1)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(11 * U, -0.54 * U); g.lineTo(11 * U, 0.54 * U); g.fill();
  }
  g.restore();
  halftone(g, w, h, U * 0.11, 0.07);
  const glow = (x, y, r, col, a) => {
    const gr = g.createRadialGradient(ax(x), ay(y), 0, ax(x), ay(y), r * U);
    gr.addColorStop(0, css(col, a)); gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr; g.fillRect(ax(x) - r * U, ay(y) - r * U, r * 2 * U, r * 2 * U);
  };
  const shade = (x, y, r, a = 0.55) => {
    const gr = g.createRadialGradient(ax(x), ay(y), r * U * 0.35, ax(x), ay(y), r * U);
    gr.addColorStop(0, `rgba(4,2,12,${a})`); gr.addColorStop(1, 'rgba(4,2,12,0)');
    g.fillStyle = gr; g.fillRect(ax(x) - r * U, ay(y) - r * U, r * 2 * U, r * 2 * U);
  };

  // upper playfield: a retro sunrise behind the bumpers, night sky around the hammock
  retroSun(g, ax(0.25), ay(9.15), 1.95 * U, 7);
  const night = g.createRadialGradient(ax(T.hammock.x), ay(T.hammock.y), 0, ax(T.hammock.x), ay(T.hammock.y), 1.15 * U);
  night.addColorStop(0, '#0b1140'); night.addColorStop(0.75, 'rgba(11,17,64,0.92)'); night.addColorStop(1, 'rgba(11,17,64,0)');
  g.fillStyle = night; g.fillRect(ax(-2.7), ay(9), 2.6 * U, 2.6 * U);
  let seed = 11;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = '#fff';
  for (let i = 0; i < 40; i++) { const a = rnd() * 7; const r = rnd() * 0.95; g.beginPath(); g.arc(ax(T.hammock.x + Math.cos(a) * r), ay(T.hammock.y + Math.sin(a) * r), 1.5 + rnd() * 3, 0, 7); g.fill(); }
  g.beginPath(); g.arc(ax(-0.92), ay(8.2), 0.17 * U, 0, 7); g.fillStyle = '#fff3b8'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(ax(-0.85), ay(8.25), 0.14 * U, 0, 7); g.fillStyle = '#0b1140'; g.fill();
  txt('WAKE ME WHEN', T.hammock.x, 7.3, 0.085, '#ffe14a');
  txt("IT'S DONE", T.hammock.x, 7.18, 0.085, '#ffe14a');
  txt('BEDTIME', T.hammock.x, 6.8, 0.06, '#c4b5fd', { italic: false });

  // top arch
  const sky = g.createLinearGradient(0, 0, 0, ay(10.9));
  sky.addColorStop(0, '#12062e'); sky.addColorStop(1, 'rgba(18,6,46,0)');
  g.fillStyle = sky; g.fillRect(0, 0, w, ay(10.9));
  txt('MORE BUILDERS THAN USERS', 0.25, 11.2, 0.15, '#ffd166');
  for (let i = 0; i < 9; i++) appIcon(g, ax(-1.9 + i * 0.54), ay(11.95 - Math.abs(i - 4) * 0.13), 0.3 * U, i, (i - 4) * 0.07);
  for (const l of T.topLanes) { g.beginPath(); g.roundRect(ax(l.x) - 0.2 * U, ay(l.y + 0.32), 0.4 * U, 0.72 * U, 0.2 * U); g.fillStyle = 'rgba(10,6,18,0.6)'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#ffd166'; g.stroke(); }
  txt("YOU'RE ABSOLUTELY RIGHT!", 0.25, 9.75, 0.13, '#fff');

  // soft shadows under the tall parts, so they sit on the sheet
  for (const b of T.bumpers) shade(b.x, b.y, 0.62, 0.7);
  shade(T.scoop.x, T.scoop.y, 0.6); shade(-0.85, 6.5, 0.9, 0.45); shade(T.hammock.x, T.hammock.y, 0.55);
  for (const sx of [-1, 1]) shade(sx * 1.45, 2.85, 0.9, 0.5);
  // pin shadows: every post, target and guide end throws a small dark pool, offset away from the lamp
  for (const p of T.posts) shade(p.x + 0.04, p.y - 0.05, 0.24, 0.6);
  for (const t of T.standups) shade(t.x + t.nx * 0.08, t.y - 0.04, 0.24, 0.5);
  for (const d of T.drops) shade(d.x + 0.03, d.y - 0.1, 0.26, 0.5);
  for (const sp of T.spinners) shade(sp.x + 0.03, sp.y - 0.06, 0.34, 0.45);
  shade(T.userTarget.x + 0.03, T.userTarget.y - 0.05, 0.26, 0.55);
  T.walls.forEach((path, i) => { if (i >= 6) for (const p of [path[0], path[path.length - 1]]) shade(p[0] + 0.04, p[1] - 0.05, 0.2, 0.5); });
  // every steel guide throws a narrow dark edge on the sheet, away from the lamp: the rails stand on the print
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  T.walls.forEach((path, i) => {
    if (i === 8 || i === 9 || i >= T.walls.length - 5) return;
    for (const [wd, a] of [[0.3, 0.16], [0.19, 0.24]]) {
      g.strokeStyle = `rgba(4,2,12,${a})`; g.lineWidth = wd * U;
      g.beginPath();
      path.forEach((p, k) => { const x = ax(p[0] + 0.035); const y = ay(p[1] - 0.045); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
  });
  g.restore();
  // the ramps overhead darken the sheet under them a little, more where they fly low
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const r of T.ramps) {
    for (const [wd, a] of [[0.62, 0.05], [0.44, 0.07], [0.28, 0.09]]) {
      g.strokeStyle = `rgba(4,2,12,${a})`; g.lineWidth = wd * U;
      g.beginPath();
      r.path.forEach((p, k) => { const x = ax(p[0] + 0.03 + p[2] * 0.06); const y = ay(p[1] - 0.04 - p[2] * 0.1); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
  }
  g.restore();

  // shot lanes: a coloured tail under every arrow and the name of the shot
  const tail = (x, y, ang, col, len = 1.5, wd = 0.2) => {
    g.save();
    g.translate(ax(x), ay(y)); g.rotate(-ang);
    const gr = g.createLinearGradient(0, 0, 0, len * U);
    gr.addColorStop(0, css(col, 0.95)); gr.addColorStop(1, css(col, 0));
    g.beginPath(); g.moveTo(-wd * U, 0); g.lineTo(wd * U, 0); g.lineTo(wd * 0.2 * U, len * U); g.lineTo(-wd * 0.2 * U, len * U); g.closePath();
    g.fillStyle = gr; g.fill();
    g.restore();
  };
  tail(-2.26, 5.45, 0.06, C.cyan); tail(2.26, 5.45, -0.06, C.cyan);
  tail(1.22, 5.55, -0.33, C.green); tail(0.07, 5.9, 0, C.orange, 1.3, 0.16); tail(0.66, 5.8, -0.05, C.magenta, 1.2, 0.18);
  tail(-1.5, 5.62, 0.2, C.gold, 1.0, 0.15);
  glow(T.scoop.x, 5.7, 0.8, C.magenta, 0.35); glow(1.35, 5.8, 0.8, C.green, 0.3); glow(0.07, 5.9, 0.6, C.orange, 0.3);
  txt('DO IT AGAIN', -2.31, 8.0, 0.15, '#7fe9ff', { rot: Math.PI / 2 });
  txt('UBER FOR X', 2.31, 8.0, 0.15, '#7fe9ff', { rot: -Math.PI / 2 });
  txt('PUBLISH', 1.5, 5.92, 0.15, '#b6ffcf', { rot: -1.24 });
  txt('LAUNCH', 0.07, 5.36, 0.09, '#ffc78f');
  txt('PROMPT BOX', 0.72, 4.98, 0.09, '#ffb3fb');
  txt('REAL USER', -1.5, 5.2, 0.085, '#ffe14a');
  txt('0 SO FAR', -1.5, 5.09, 0.06, '#fff', { italic: false });
  txt('FIX IT', -2.42, 6.12, 0.085, '#ffb454', { rot: Math.PI / 2 });
  txt('YES TO ALL', 2.42, 6.2, 0.075, '#4ade80', { rot: -Math.PI / 2 });
  // slot under the drop target bank
  g.save();
  g.translate(ax(-0.85), ay(6.45)); g.rotate(0.165);
  g.fillStyle = 'rgba(4,2,12,0.85)'; g.beginPath(); g.roundRect(-0.66 * U, -0.07 * U, 1.32 * U, 0.14 * U, 8); g.fill();
  g.restore();
  bubble(g, ax(-0.62), ay(7.22), 0.1 * U, 'me', 'make it better', -0.1);
  bubble(g, ax(1.02), ay(7.5), 0.085 * U, 'bot', "You're absolutely right!", 0.08);

  // the logo and its two side pieces: a leaning tower of apps and a rocket of more apps
  logo(g, ax(0), ay(4.55), 0.6 * U);
  g.save();
  g.translate(ax(0), ay(4.07));
  g.fillStyle = INK; g.beginPath(); g.roundRect(-1.02 * U, -0.1 * U, 2.04 * U, 0.2 * U, 0.1 * U); g.fill();
  g.restore();
  txt('V I B E   C O D I N G   P I N B A L L', 0, 4.07, 0.085, '#3fe0f5', { stroke: null, italic: false });
  for (let i = 0; i < 4; i++) appIcon(g, ax(-1.9 + (i % 2) * 0.07 - i * 0.02), ay(4.02 + i * 0.3), 0.3 * U, i + 3, (i % 2 ? 0.1 : -0.12));
  // rocket
  g.save();
  g.translate(ax(1.88), ay(4.72)); g.rotate(0.3);
  g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 0.03 * U;
  g.beginPath(); g.moveTo(-0.1 * U, 0.3 * U); g.quadraticCurveTo(0, 0.75 * U, 0.1 * U, 0.3 * U); g.fillStyle = '#ffe14a'; g.fill(); g.stroke();
  for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * 0.1 * U, 0.05 * U); g.lineTo(sx * 0.26 * U, 0.34 * U); g.lineTo(sx * 0.1 * U, 0.28 * U); g.closePath(); g.fillStyle = '#ff4d6d'; g.fill(); g.stroke(); }
  g.beginPath(); g.moveTo(0, -0.42 * U); g.quadraticCurveTo(0.2 * U, -0.1 * U, 0.13 * U, 0.3 * U); g.lineTo(-0.13 * U, 0.3 * U); g.quadraticCurveTo(-0.2 * U, -0.1 * U, 0, -0.42 * U);
  g.fillStyle = '#f4f7ff'; g.fill(); g.stroke();
  g.beginPath(); g.arc(0, -0.05 * U, 0.07 * U, 0, 7); g.fillStyle = '#22d3ee'; g.fill(); g.stroke();
  g.restore();
  for (let i = 0; i < 3; i++) appIcon(g, ax(1.72 + i * 0.13), ay(4.22 - i * 0.14 + (i === 1 ? 0.05 : 0)), (0.2 - i * 0.03) * U, i + 6, 0.3 - i * 0.2);

  // the USERS dial: the needle is a real part on top of the sheet
  {
    const { x, y, r } = dial;
    g.save();
    g.translate(ax(x), ay(y));
    g.beginPath(); g.arc(0, 0, (r + 0.07) * U, Math.PI, 0); g.lineTo((r + 0.07) * U, 0.33 * U); g.lineTo(-(r + 0.07) * U, 0.33 * U); g.closePath();
    g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(0, 0, r * U, Math.PI, 0); g.closePath();
    const fg = g.createLinearGradient(0, -r * U, 0, 0);
    fg.addColorStop(0, '#fff8e2'); fg.addColorStop(1, '#f1dfb2');
    g.fillStyle = fg; g.fill();
    const wedge = (a0, a1, col) => { g.beginPath(); g.arc(0, 0, r * 0.97 * U, -a0, -a1, true); g.arc(0, 0, r * 0.72 * U, -a1, -a0); g.closePath(); g.fillStyle = col; g.fill(); };
    wedge(Math.PI, Math.PI * 0.8, '#ff4d6d'); wedge(Math.PI * 0.8, Math.PI * 0.45, '#ffb454'); wedge(Math.PI * 0.45, 0, '#4ade80');
    g.strokeStyle = INK; g.lineWidth = 3;
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10); g.beginPath(); g.moveTo(Math.cos(a) * r * 0.97 * U, -Math.sin(a) * r * 0.97 * U); g.lineTo(Math.cos(a) * r * (i % 5 ? 0.86 : 0.76) * U, -Math.sin(a) * r * (i % 5 ? 0.86 : 0.76) * U); g.stroke(); }
    g.restore();
    txt('0', x - r * 0.56, y + 0.09, 0.11, INK, { stroke: null });
    txt('MUM', x - r * 0.3, y + r * 0.5, 0.062, INK, { stroke: null, italic: false });
    txt('1M', x + r * 0.56, y + 0.09, 0.085, INK, { stroke: null });
    txt('USERS', x, y - 0.22, 0.13, '#ff4d6d', { stroke: '#fff8e2', sw: 0.2 });
  }
  // the arc of mode lights around the dial
  for (const p of modeArc) { g.beginPath(); g.arc(ax(p.x), ay(p.y), 0.21 * U, 0, 7); g.fillStyle = INK; g.fill(); }

  // lower playfield
  const low = g.createLinearGradient(0, ay(2.0), 0, ay(0));
  low.addColorStop(0, 'rgba(10,4,24,0)'); low.addColorStop(1, 'rgba(10,4,24,0.95)');
  g.fillStyle = low; g.fillRect(0, ay(2.0), w, 2.0 * U + 4);
  g.strokeStyle = css(C.red, 0.75); g.lineWidth = 0.05 * U; g.lineJoin = 'round';
  for (let i = 0; i < 3; i++) { g.globalAlpha = 0.35 + i * 0.25; g.beginPath(); g.moveTo(ax(-0.4 + i * 0.08), ay(1.5 - i * 0.17)); g.lineTo(ax(0), ay(1.32 - i * 0.17)); g.lineTo(ax(0.4 - i * 0.08), ay(1.5 - i * 0.17)); g.stroke(); }
  g.globalAlpha = 1;
  txt('SAFETY NET', 0, 2.07, 0.06, '#4ade80');
  txt('UNDO', -2.37, 3.25, 0.085, '#4ade80', { rot: Math.PI / 2 });
  txt('UNDO', 2.37, 3.25, 0.085, '#4ade80', { rot: -Math.PI / 2 });
  for (const sx of [-1, 1]) { g.save(); g.translate(ax(sx * 1.9), ay(3.1)); g.fillStyle = css(C.blue, 0.85); g.beginPath(); g.moveTo(0, 0.2 * U); g.lineTo(-0.09 * U, 0); g.lineTo(0.09 * U, 0); g.fill(); g.restore(); }

  // shooter lane
  {
    const lx0 = ax(T.right + 0.02);
    const lw = (T.laneRight - T.right - 0.04) * U;
    const wood = g.createLinearGradient(lx0, 0, lx0 + lw, 0);
    wood.addColorStop(0, '#3a2412'); wood.addColorStop(0.2, '#6e4a26'); wood.addColorStop(0.5, '#7d5630'); wood.addColorStop(0.8, '#6a4522'); wood.addColorStop(1, '#33200f');
    g.fillStyle = wood; g.fillRect(lx0, 0, lw, h);
    let sd = 41;
    const rn = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${rn() < 0.5 ? '30,16,6' : '255,214,160'},${0.05 + rn() * 0.09})`; g.fillRect(lx0 + rn() * lw, rn() * h, 1 + rn() * 2, 80 + rn() * 500); }
    // the groove the ball has worn, darker in the middle, and the grey trail of a thousand launches
    const gv = g.createLinearGradient(lx0 + lw * 0.3, 0, lx0 + lw * 0.7, 0);
    gv.addColorStop(0, 'rgba(20,10,4,0)'); gv.addColorStop(0.5, 'rgba(20,10,4,0.5)'); gv.addColorStop(1, 'rgba(20,10,4,0)');
    g.fillStyle = gv; g.fillRect(lx0 + lw * 0.3, ay(9.9), lw * 0.4, h);
    g.fillStyle = 'rgba(8,4,14,0.55)'; g.fillRect(lx0, 0, lw, ay(10.4));
  }
  g.strokeStyle = css(C.amber, 0.9); g.lineWidth = 0.035 * U;
  for (let y = 1.2; y < 9.6; y += 0.42) { g.globalAlpha = 0.25 + 0.5 * (y / 9.6); g.beginPath(); g.moveTo(ax(2.72), ay(y)); g.lineTo(ax(2.85), ay(y + 0.14)); g.lineTo(ax(2.98), ay(y)); g.stroke(); }
  g.globalAlpha = 1;
  // The upper half carries most of the parts. The print is held back there (darker, calmer), so bumpers,
  // ramps, wires and lit inserts stand out against it instead of drowning in it.
  {
    const veil = g.createLinearGradient(0, ay(6.2), 0, ay(7.6));
    veil.addColorStop(0, 'rgba(7,4,20,0)'); veil.addColorStop(1, 'rgba(7,4,20,0.12)');
    g.fillStyle = veil; g.fillRect(0, 0, ax(T.right + 0.02), ay(6.2));
  }
  // wear, as on every machine that is played: pale tracks where the ball always runs, a little grime at the flippers
  g.save();
  g.lineCap = 'round';
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      g.strokeStyle = `rgba(255,255,255,${0.035 - k * 0.004})`; g.lineWidth = (0.05 + k * 0.012) * U;
      g.beginPath(); g.moveTo(ax(sx * (1.95 + k * 0.012)), ay(3.3)); g.quadraticCurveTo(ax(sx * 1.9), ay(2.0), ax(sx * (0.5 + k * 0.05)), ay(1.25 - k * 0.02)); g.stroke();
    }
    const grime = g.createRadialGradient(ax(sx * 0.75), ay(1.45), 0, ax(sx * 0.75), ay(1.45), 0.75 * U);
    grime.addColorStop(0, 'rgba(6,3,10,0.3)'); grime.addColorStop(1, 'rgba(6,3,10,0)');
    g.fillStyle = grime; g.fillRect(ax(sx * 0.75) - 0.75 * U, ay(1.45) - 0.75 * U, 1.5 * U, 1.5 * U);
  }
  g.restore();
  // printed edge
  g.strokeStyle = INK; g.lineWidth = 0.1 * U; g.strokeRect(0, 0, w, h);
}

// ---------- backbox translite ----------
export function drawTranslite(g, w, h) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0b0a3a'); bg.addColorStop(0.5, '#4a1688'); bg.addColorStop(0.8, '#c0307f'); bg.addColorStop(1, '#ff8a3d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  let seed = 3;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = '#fff';
  for (let i = 0; i < 140; i++) { g.globalAlpha = 0.3 + rnd() * 0.7; g.beginPath(); g.arc(rnd() * w, rnd() * h * 0.6, 0.8 + rnd() * 2.2, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  retroSun(g, w * 0.5, h * 0.74, h * 0.4, 7);
  // skyline of app icons: a city where every building is an app nobody opened
  const cols = 15;
  for (let c = 0; c < cols; c++) {
    const n = 2 + Math.floor(rnd() * 5) + (c > 4 && c < 10 ? -1 : 2);
    const s = w / cols * 0.86;
    for (let k = 0; k < n; k++) appIcon(g, (c + 0.5) * (w / cols), h - s * 0.55 - k * s * 0.94, s, c * 3 + k, (rnd() - 0.5) * 0.08);
  }
  // ground haze so the logo and the figures read
  const haze = g.createLinearGradient(0, h * 0.25, 0, h);
  haze.addColorStop(0, 'rgba(10,6,40,0)'); haze.addColorStop(1, 'rgba(10,6,40,0.45)');
  g.fillStyle = haze; g.fillRect(0, 0, w, h);
  sleeper(g, w * 0.2, h * 0.6, h * 0.17);
  yesbot(g, w * 0.77, h * 0.53, h * 0.16);
  bubble(g, w * 0.76, h * 0.27, h * 0.05, 'bot', "You're absolutely right!", 0.03);
  bubble(g, w * 0.25, h * 0.86, h * 0.042, 'me', 'make it better', -0.04);
  logo(g, w * 0.5, h * 0.19, h * 0.25, -0.03);
  label(g, 'P  I  N  B  A  L  L', w * 0.5, h * 0.36, h * 0.07, '#3fe0f5');
  g.fillStyle = 'rgba(8,4,20,0.88)'; g.fillRect(0, h * 0.925, w, h * 0.075);
  label(g, 'APPS SHIPPED THIS WEEK: 14      USERS: 3 (2 ARE ME)', w * 0.5, h * 0.965, h * 0.043, '#ffd166', { stroke: null });
  g.strokeStyle = INK; g.lineWidth = 10; g.strokeRect(0, 0, w, h);
}

// ---------- speaker panel under the translite (the display sits in the middle) ----------
export function drawSpeakerPanel(g, w, h) {
  g.fillStyle = '#0b0a12'; g.fillRect(0, 0, w, h);
  stripes(g, w, h, ['rgba(255,61,242,0.16)', null, 'rgba(34,211,238,0.12)', null], 0.6, 38);
  // two small speakers flank a display that takes most of the panel, the way a modern head is laid out
  for (const cx of [w * 0.068, w * 0.932]) {
    const r = h * 0.23;
    g.beginPath(); g.arc(cx, h / 2, r * 1.14, 0, 7);
    const rg = g.createLinearGradient(cx - r, 0, cx + r, h);
    rg.addColorStop(0, '#d7dbe6'); rg.addColorStop(0.5, '#646b7d'); rg.addColorStop(1, '#c0c5d2');
    g.fillStyle = rg; g.fill();
    g.beginPath(); g.arc(cx, h / 2, r, 0, 7); g.fillStyle = '#06060a'; g.fill();
    g.fillStyle = '#2b2f3c';
    const step = r / 7;
    for (let y = -r; y <= r; y += step) for (let x = -r + ((Math.round(y / step) & 1) ? step / 2 : 0); x <= r; x += step) { if (x * x + y * y < r * r * 0.9) { g.beginPath(); g.arc(cx + x, h / 2 + y, step * 0.3, 0, 7); g.fill(); } }
  }
  // dark well for the display
  g.fillStyle = '#020203'; g.beginPath(); g.roundRect(w * 0.138, h * 0.12, w * 0.724, h * 0.76, 14); g.fill();
  g.strokeStyle = '#3a3f4e'; g.lineWidth = 6; g.stroke();
}

// ---------- cabinet side art (also used on the backbox sides and the inner blades) ----------
export function drawSideArt(g, w, h) {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#1a0a44'); bg.addColorStop(0.5, '#0b0a20'); bg.addColorStop(1, '#2a0a3c');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  stripes(g, w, h, ['#ff3df2', '#0b0a20', '#22d3ee', '#0b0a20', '#ffd166', '#0b0a20', '#0b0a20', '#0b0a20', '#0b0a20', '#0b0a20'], 0.8, w / 26);
  halftone(g, w, h, 16, 0.06);
  for (let i = 0; i < 12; i++) appIcon(g, w * (0.08 + i * 0.08), h * (0.78 - Math.sin(i * 0.9) * 0.1 - i * 0.02), h * (0.1 + (i % 3) * 0.03), i, (i % 2 ? 0.2 : -0.15));
  logo(g, w * 0.5, h * 0.36, h * 0.3, -0.06);
  label(g, 'ZERO USERS WERE HARMED', w * 0.5, h * 0.62, h * 0.06, '#3fe0f5');
}

// ---------- cabinet front with the coin door ----------
export function drawFront(g, w, h) {
  g.fillStyle = '#0b0a14'; g.fillRect(0, 0, w, h);
  stripes(g, w, h, ['#ff3df2', '#0b0a14', '#22d3ee', '#0b0a14', '#0b0a14', '#0b0a14'], 0.7, w / 22);
  const dw = w * 0.34;
  const dx = (w - dw) / 2;
  g.beginPath(); g.roundRect(dx, h * 0.14, dw, h * 0.74, 14);
  const mg = g.createLinearGradient(dx, 0, dx + dw, h);
  mg.addColorStop(0, '#3a3f4e'); mg.addColorStop(0.5, '#1a1d28'); mg.addColorStop(1, '#343947');
  g.fillStyle = mg; g.fill(); g.strokeStyle = '#8b93a8'; g.lineWidth = 5; g.stroke();
  for (const sx of [0.3, 0.7]) {
    const x = dx + dw * sx;
    g.beginPath(); g.roundRect(x - dw * 0.11, h * 0.24, dw * 0.22, h * 0.22, 8); g.fillStyle = '#ff4d6d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
    label(g, '1 CREDIT', x, h * 0.31, h * 0.035, '#fff', { stroke: null });
    g.fillStyle = INK; g.fillRect(x - 3, h * 0.36, 6, h * 0.07);
  }
  g.beginPath(); g.arc(dx + dw / 2, h * 0.62, h * 0.04, 0, 7); g.fillStyle = '#c9ceda'; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  label(g, 'OUT OF CREDITS? UPGRADE AGAIN', dx + dw / 2, h * 0.78, h * 0.034, '#ffd166', { stroke: null });
  label(g, 'START', w * 0.12, h * 0.405, h * 0.05, '#fff');
}

// Draw text stretched vertically to compensate for perspective foreshortening along sloped planes.
function stretchedLabel(g, str, x, y, px, fill, { sx = 1, sy = 1, maxW = 0, ...opts } = {}) {
  if (maxW > 0) {
    g.font = opts.font || F(px, opts.italic ?? true);
    const tw = g.measureText(str).width;
    if (tw > 0) sx = Math.min(sx, maxW / tw);
  }
  g.save();
  g.translate(x, y);
  g.scale(sx, sy);
  label(g, str, 0, 0, px, fill, opts);
  g.restore();
}

// ---------- apron with its two cards ----------
export function drawApron(g, w, h) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#15101f'); bg.addColorStop(1, '#07060c');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  stripes(g, w, h, ['rgba(255,61,242,0.5)', null, 'rgba(34,211,238,0.4)', null, null, null, null, null], 0.9, 30);
  const card = (x, cw, title, lines, col) => {
    // Keep cards in the upper 64% of the apron canvas so the lockdown bar never clips the lower lines.
    const ch = h * 0.615;
    const bodyPx = ch * 0.095;
    g.font = F(bodyPx, false);
    const maxLineW = Math.max(...lines.map((ln) => g.measureText(ln).width), 1);
    const bodySx = Math.min(0.68, (cw - 38) / maxLineW);
    g.save();
    g.translate(x, h * 0.025);
    g.beginPath(); g.roundRect(0, 0, cw, ch, 12);
    g.fillStyle = '#f6efd8'; g.fill(); g.lineWidth = 6; g.strokeStyle = css(col); g.stroke();
    g.fillStyle = css(col); g.fillRect(6, 6, cw - 12, ch * 0.21);
    stretchedLabel(g, title, cw / 2, ch * 0.125, ch * 0.115, '#fff', { sx: 0.72, sy: 1.62, maxW: cw - 30, sw: 0.2 });
    lines.forEach((ln, i) => {
      stretchedLabel(g, ln, 20, ch * (0.33 + i * 0.185), bodyPx, INK, { sx: bodySx, sy: 1.62, align: 'left', stroke: null, italic: false });
    });
    g.restore();
  };
  card(w * 0.025, w * 0.325, 'HOW TO BUILD AN APP', ['1. TYPE "MAKE IT BETTER"', '2. CLICK ACCEPT ALL', '3. DO NOT READ ANYTHING', '4. SHIP IT.  5. REPEAT'], C.magenta);
  card(w * 0.65, w * 0.325, 'PRICE LIST', ['1 PLAY ......... 1 CREDIT', 'USERS ........ NOT INCLUDED', 'UNDO ...... WORKS ONCE', 'WHO IS JASON? . NOBODY KNOWS'], C.cyan);
}

// ---------- small printed parts ----------
export function drawInsert(c, shape, text) {
  const s = 128;
  c.save();
  c.beginPath();
  if (shape === 'arrow') { c.moveTo(64, 5); c.lineTo(122, 120); c.lineTo(64, 96); c.lineTo(6, 120); c.closePath(); }
  else if (shape === 'rect') c.roundRect(6, 22, 116, 84, 18);
  else c.arc(64, 64, 59, 0, 7);
  c.fillStyle = '#000'; c.fill();
  c.clip();
  const gr = c.createRadialGradient(64, 64, 4, 64, 64, 70);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#d6d6d6'); gr.addColorStop(1, '#8c8c8c');
  c.fillStyle = gr; c.fillRect(0, 0, s, s);
  // the star-cut facets of a real insert
  c.translate(64, 64);
  c.fillStyle = 'rgba(0,0,0,0.11)';
  for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.beginPath(); c.moveTo(0, 0); c.lineTo(90, -12); c.lineTo(90, 12); c.fill(); }
  c.restore();
  c.beginPath();
  if (shape === 'arrow') { c.moveTo(64, 5); c.lineTo(122, 120); c.lineTo(64, 96); c.lineTo(6, 120); c.closePath(); }
  else if (shape === 'rect') c.roundRect(6, 22, 116, 84, 18);
  else c.arc(64, 64, 59, 0, 7);
  c.lineWidth = 9; c.strokeStyle = '#000'; c.lineJoin = 'round'; c.stroke();
  // the routed edge of the hole: a thin bright bevel inside the black keyline
  c.save(); c.clip(); c.lineWidth = 15; c.strokeStyle = 'rgba(255,255,255,0.5)'; c.stroke(); c.lineWidth = 9; c.strokeStyle = '#000'; c.stroke(); c.restore();
  if (text) {
    c.fillStyle = '#000';
    c.font = F(text.length > 3 ? 30 : text.length > 2 ? 40 : text.length > 1 ? 54 : 84, false);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 64, shape === 'arrow' ? 80 : 69);
  }
}
export function drawBumperCap(c, s, text) {
  c.translate(s / 2, s / 2);
  c.beginPath(); c.arc(0, 0, s * 0.49, 0, 7); c.fillStyle = '#fff'; c.fill();
  c.fillStyle = '#7d7d7d';
  for (let i = 0; i < 10; i++) { c.rotate(Math.PI / 5); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, s * 0.49, -0.16, 0.16); c.fill(); }
  c.beginPath(); c.arc(0, 0, s * 0.47, 0, 7); c.lineWidth = s * 0.05; c.strokeStyle = '#111'; c.stroke();
  c.beginPath(); c.arc(0, 0, s * 0.3, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = s * 0.035; c.stroke();
  label(c, text, 0, s * 0.01, s * (text.length > 4 ? 0.135 : 0.17), '#111', { stroke: null });
}
// drawn in table coordinates: the caller gives the box [x0, x1] x [y0, y1] the canvas covers
export function drawSlingPlastic(c, w, h, side, lines) {
  const gr = c.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#bdbdbd');
  c.fillStyle = gr; c.fillRect(0, 0, w, h);
  stripes(c, w, h, ['rgba(0,0,0,0.22)', null, null], 0.6, w / 5);
  c.save();
  c.translate(w * (side === 'left' ? 0.25 : 0.75), h * 0.52);
  c.rotate(side === 'left' ? Math.PI / 2 : -Math.PI / 2);
  label(c, lines[0], 0, -w * 0.02, w * 0.17, '#111', { stroke: '#fff', sw: 0.2 });
  c.restore();
  appIcon(c, w * (side === 'left' ? 0.56 : 0.44), h * 0.8, w * 0.3, side === 'left' ? 0 : 4, side === 'left' ? -0.2 : 0.2);
}
export function drawSign(c, w, h, text, col) {
  c.fillStyle = '#07060c'; c.beginPath(); c.roundRect(0, 0, w, h, h * 0.2); c.fill();
  c.strokeStyle = css(col); c.lineWidth = h * 0.09; c.beginPath(); c.roundRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14, h * 0.16); c.stroke();
  let px = h * 0.56;
  c.font = F(px);
  const tw = c.measureText(text).width;
  if (tw > w * 0.86) px *= (w * 0.86) / tw;
  label(c, text, w / 2, h * 0.53, px, '#fff', { stroke: css(col), sw: 0.12 });
}
// the two numbers of the running joke, as a row of lamps: redrawn only when they change
export function drawCounter(c, w, h, apps, users) {
  c.fillStyle = '#050308'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#3a3f4e'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
  const cell = (x, cw, title, value, col) => {
    stretchedLabel(c, title, x + cw / 2, h * 0.19, h * 0.11, '#c9d2e6', { sx: 0.84, sy: 1.48, maxW: cw - 20, stroke: null, italic: false });
    c.fillStyle = '#120a06'; c.fillRect(x + 10, h * 0.35, cw - 20, h * 0.56);
    const valPx = h * 0.29;
    stretchedLabel(c, value, x + cw / 2, h * 0.65, valPx, col, {
      sx: 0.86, sy: 1.52, maxW: cw - 34, stroke: null, italic: false, font: `900 ${Math.round(valPx)}px ui-monospace, Menlo, Consolas, monospace`,
    });
  };
  cell(0, w * 0.58, 'APPS SHIPPED', String(apps).padStart(4, '0'), '#4ade80');
  cell(w * 0.58, w * 0.42, 'USERS', String(users).padStart(2, '0'), '#ff4d6d');
}
export function drawSpinnerFace(c, w, h) {
  c.fillStyle = '#e9ecf5'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#4a1688'; c.fillRect(6, 6, w - 12, h - 12);
  label(c, 'Zzz', w / 2, h * 0.54, h * 0.6, '#ffe14a', { sw: 0.16 });
}
export function drawTargetFace(c, s, text, round) {
  c.fillStyle = '#fff'; c.fillRect(0, 0, s, s);
  if (round) { c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, s, s); c.beginPath(); c.arc(s / 2, s / 2, s * 0.46, 0, 7); c.fillStyle = '#fff'; c.fill(); }
  c.strokeStyle = '#111'; c.lineWidth = s * 0.08;
  if (round) { c.beginPath(); c.arc(s / 2, s / 2, s * 0.42, 0, 7); c.stroke(); } else c.strokeRect(s * 0.04, s * 0.04, s * 0.92, s * 0.92);
  label(c, text, s / 2, s * 0.54, s * (text.length > 1 ? 0.3 : 0.66), '#111', { stroke: null, italic: false });
}
export function drawGlass(g, w, h) {
  g.clearRect(0, 0, w, h);
  const streak = (x0, wd, a) => {
    const gr = g.createLinearGradient(x0, 0, x0 + wd, 0);
    gr.addColorStop(0, 'rgba(180,200,255,0)'); gr.addColorStop(0.5, `rgba(190,210,255,${a})`); gr.addColorStop(1, 'rgba(180,200,255,0)');
    g.fillStyle = gr;
    g.save(); g.transform(1, 0, -0.55, 1, h * 0.3, 0); g.fillRect(x0, 0, wd, h); g.restore();
  };
  streak(w * 0.08, w * 0.22, 0.5); streak(w * 0.36, w * 0.06, 0.35); streak(w * 0.7, w * 0.3, 0.3);
  // a little dust and a few fingerprints, as on every machine that is loved
  let seed = 5;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 160; i++) { g.globalAlpha = 0.15 + rnd() * 0.4; g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.4 + rnd() * 1.1, 0, 7); g.fill(); }
  g.globalAlpha = 0.2; g.strokeStyle = '#fff'; g.lineWidth = 1;
  for (const [x, y] of [[w * 0.2, h * 0.9], [w * 0.78, h * 0.93], [w * 0.6, h * 0.5]]) for (let r = 4; r < 20; r += 4) { g.beginPath(); g.ellipse(x, y, r, r * 1.3, 0.4, 0.3, 5.2); g.stroke(); }
  g.globalAlpha = 1;
}
