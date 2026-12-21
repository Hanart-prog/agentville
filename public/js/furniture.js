// Furniture catalog. Every item is built from boxes in a local footprint
// (w × h tiles, unrotated) plus optional decorations, and lists "spots":
// tiles where a character can sit or stand to use it.
import { iso, box, faceQuad, ellipse, poly, shade } from './iso.js';

const legs = (x0, y0, x1, y1, z, c, s = 0.07) => [
  [x0, y0, 0, s, s, z, c], [x1 - s, y0, 0, s, s, z, c], [x0, y1 - s, 0, s, s, z, c], [x1 - s, y1 - s, 0, s, s, z, c],
];
const row = (n, y, face, act, pose, chair, dx = 0) => Array.from({ length: n }, (_, i) => ({ x: i + dx, y, face, act, pose, chair }));

export const CATALOG = {
  deskpod: {
    name: 'Desk pod', icon: '💻', cat: 'Work', w: 2, h: 1,
    parts: [
      ...legs(0.06, 0.12, 1.94, 0.9, 0.5, '$metal'),
      [0.04, 0.1, 0.5, 1.92, 0.82, 0.07, '$wood'],
      [0.18, 0.2, 0.62, 0.64, 0.08, 0.42, '#2a2f3a', { screen: 'S', slot: 0 }],
      [1.18, 0.2, 0.62, 0.64, 0.08, 0.42, '#2a2f3a', { screen: 'S', slot: 1 }],
      [0.45, 0.27, 0.57, 0.1, 0.08, 0.05, '#3a3f4a'], [1.45, 0.27, 0.57, 0.1, 0.08, 0.05, '#3a3f4a'],
      [0.25, 0.55, 0.57, 0.5, 0.18, 0.02, '#e6e8ee'], [1.25, 0.55, 0.57, 0.5, 0.18, 0.02, '#e6e8ee'],
      [1.82, 0.62, 0.57, 0.08, 0.08, 0.1, '$accent'],
    ],
    spots: row(2, 1, 'N', 'work', 'sit', 'office'),
  },
  standdesk: {
    name: 'Standing desk', icon: '🧍', cat: 'Work', w: 1, h: 1,
    parts: [[0.45, 0.35, 0, 0.1, 0.1, 0.95, '$metal'], [0.05, 0.15, 0.95, 0.9, 0.7, 0.06, '$wood'],
      [0.2, 0.22, 1.05, 0.6, 0.08, 0.4, '#2a2f3a', { screen: 'S', slot: 0 }]],
    spots: [{ x: 0, y: 1, face: 'N', act: 'work', pose: 'stand' }],
  },
  whiteboard: {
    name: 'Whiteboard', icon: '📋', cat: 'Work', w: 2, h: 1,
    parts: [[0.1, 0.4, 0, 0.06, 0.06, 0.6, '$metal'], [1.84, 0.4, 0, 0.06, 0.06, 0.6, '$metal'],
      [0.02, 0.4, 0.55, 1.96, 0.08, 0.95, '#f7f8fa', { draw: 'whiteboard' }]],
    spots: row(2, 1, 'N', 'think', 'stand'),
  },
  conference: {
    name: 'Review table', icon: '🧑‍⚖️', cat: 'Review', w: 4, h: 2,
    parts: [...legs(0.3, 0.3, 3.7, 1.7, 0.5, '$wood2', 0.12), [0.05, 0.08, 0.5, 3.9, 1.84, 0.08, '$wood2', { top: '$wood' }],
      [0.5, 0.6, 0.58, 0.5, 0.35, 0.03, '#2a2f3a'], [2.9, 1.0, 0.58, 0.5, 0.35, 0.03, '#2a2f3a'], [1.8, 0.8, 0.58, 0.3, 0.3, 0.05, '$accent']],
    spots: [...row(4, -1, 'S', 'review', 'sit', 'office'), ...row(4, 2, 'N', 'review', 'sit', 'office')],
  },
  bigscreen: {
    name: 'PR wall screen', icon: '🖥️', cat: 'Review', w: 3, h: 1,
    parts: [[1.4, 0.4, 0, 0.2, 0.2, 0.7, '#30343e'], [0.05, 0.35, 0.7, 2.9, 0.14, 1.2, '#1c2029', { screen: 'S', slot: 'pr', draw: 'prscreen' }]],
    spots: [],
  },
  securitygate: {
    name: 'Security scanner', icon: '🛡️', cat: 'Review', w: 1, h: 1,
    parts: [[0, 0.1, 0, 0.18, 0.8, 1.6, '#cfd5de'], [0.82, 0.1, 0, 0.18, 0.8, 1.6, '#cfd5de'], [0, 0.1, 1.6, 1, 0.8, 0.18, '#cfd5de', { draw: 'scanner' }]],
    spots: [], walkable: true,
  },
  serverrack: {
    name: 'Server rack', icon: '🗄️', cat: 'Review', w: 1, h: 1,
    parts: [[0.08, 0.08, 0, 0.84, 0.84, 1.8, '#20242d', { draw: 'leds' }]],
    spots: [{ x: 0, y: 1, face: 'N', act: 'think', pose: 'stand' }],
  },
  pooltable: {
    name: 'Pool table', icon: '🎱', cat: 'Fun', w: 3, h: 2,
    parts: [...legs(0.2, 0.2, 2.8, 1.8, 0.45, '$wood2', 0.18), [0.05, 0.05, 0.45, 2.9, 1.9, 0.15, '$wood2'], [0.22, 0.22, 0.6, 2.56, 1.56, 0.01, '#1f8a4c', { draw: 'pool' }]],
    spots: [{ x: -1, y: 0, face: 'E', act: 'play', pose: 'stand' }, { x: 3, y: 1, face: 'W', act: 'play', pose: 'stand' }, { x: 1, y: 2, face: 'N', act: 'play', pose: 'stand' }, { x: 2, y: -1, face: 'S', act: 'play', pose: 'stand' }],
  },
  foosball: {
    name: 'Foosball', icon: '⚽', cat: 'Fun', w: 2, h: 1,
    parts: [...legs(0.15, 0.15, 1.85, 0.85, 0.5, '#333'), [0.08, 0.1, 0.5, 1.84, 0.8, 0.22, '$fabric2', { draw: 'foos' }], [0.16, 0.18, 0.6, 1.68, 0.64, 0.01, '#2e9c57']],
    spots: [{ x: -1, y: 0, face: 'E', act: 'play', pose: 'stand' }, { x: 2, y: 0, face: 'W', act: 'play', pose: 'stand' }],
  },
  pingpong: {
    name: 'Ping-pong', icon: '🏓', cat: 'Fun', w: 3, h: 2,
    parts: [...legs(0.3, 0.3, 2.7, 1.7, 0.5, '#444', 0.1), [0.05, 0.1, 0.5, 2.9, 1.8, 0.06, '#1d5fa3', { draw: 'pingpong' }], [1.47, 0.1, 0.56, 0.06, 1.8, 0.12, '#eeeeee']],
    spots: [{ x: -1, y: 1, face: 'E', act: 'play', pose: 'stand' }, { x: 3, y: 0, face: 'W', act: 'play', pose: 'stand' }],
  },
  arcade: {
    name: 'Arcade cabinet', icon: '🕹️', cat: 'Fun', w: 1, h: 1,
    parts: [[0.1, 0.1, 0, 0.8, 0.8, 1.4, '$fabric'], [0.15, 0.85, 0.9, 0.7, 0.06, 0.4, '#111', { screen: 'S', slot: 'game' }], [0.12, 0.6, 0.75, 0.76, 0.3, 0.06, '#222'], [0.1, 0.1, 1.4, 0.8, 0.8, 0.16, '$accent']],
    spots: [{ x: 0, y: 1, face: 'N', act: 'game', pose: 'stand' }],
  },
  dartboard: {
    name: 'Dartboard', icon: '🎯', cat: 'Fun', w: 1, h: 1,
    parts: [[0.2, 0.4, 0, 0.6, 0.1, 0.5, '$wood2'], [0.1, 0.4, 0.5, 0.8, 0.1, 0.8, '$wood2', { draw: 'dart' }]],
    spots: [{ x: 0, y: 2, face: 'N', act: 'play', pose: 'stand' }],
  },
  jukebox: {
    name: 'Jukebox', icon: '🎵', cat: 'Fun', w: 1, h: 1,
    parts: [[0.1, 0.15, 0, 0.8, 0.7, 1.15, '$fabric2'], [0.18, 0.8, 0.3, 0.64, 0.06, 0.7, '#ffcf5a', { draw: 'jukebox' }], [0.1, 0.15, 1.15, 0.8, 0.7, 0.1, '$accent']],
    spots: [{ x: 0, y: 1, face: 'N', act: 'music', pose: 'stand' }],
  },
  couch: {
    name: 'Couch', icon: '🛋️', cat: 'Lounge', w: 3, h: 1,
    parts: [[0, 0, 0, 3, 1, 0.3, '$fabric'], [0, 0, 0.3, 3, 0.25, 0.45, '$fabric'], [0, 0.25, 0.3, 0.22, 0.75, 0.18, '$fabric'], [2.78, 0.25, 0.3, 0.22, 0.75, 0.18, '$fabric'],
      [0.22, 0.25, 0.3, 2.56, 0.7, 0.05, '$fabric', { top: 'lighter' }]],
    spots: row(3, 0, 'S', 'sit', 'sit'), seatInside: true,
  },
  armchair: {
    name: 'Armchair', icon: '💺', cat: 'Lounge', w: 1, h: 1,
    parts: [[0.05, 0.05, 0, 0.9, 0.9, 0.3, '$fabric2'], [0.05, 0.05, 0.3, 0.9, 0.22, 0.42, '$fabric2'], [0.05, 0.27, 0.3, 0.16, 0.68, 0.16, '$fabric2'], [0.79, 0.27, 0.3, 0.16, 0.68, 0.16, '$fabric2']],
    spots: [{ x: 0, y: 0, face: 'S', act: 'sit', pose: 'sit' }], seatInside: true,
  },
  beanbag: {
    name: 'Beanbag', icon: '🫘', cat: 'Lounge', w: 1, h: 1,
    parts: [[0.15, 0.15, 0, 0.7, 0.7, 0.01, '$fabric2', { draw: 'beanbag' }]],
    spots: [{ x: 0, y: 0, face: 'S', act: 'sit', pose: 'sit' }], seatInside: true,
  },
  nappod: {
    name: 'Nap pod', icon: '😴', cat: 'Lounge', w: 1, h: 2,
    parts: [[0.05, 0.05, 0, 0.9, 1.9, 0.35, '#e8ecf2'], [0.05, 0.05, 0.35, 0.9, 0.55, 0.55, '#dfe4ec', { top: '#cfd6e1' }], [0.15, 0.6, 0.35, 0.7, 1.25, 0.06, '$fabric']],
    spots: [{ x: 0, y: 1, face: 'S', act: 'nap', pose: 'nap' }], seatInside: true,
  },
  tv: {
    name: 'TV', icon: '📺', cat: 'Lounge', w: 2, h: 1,
    parts: [[0.1, 0.25, 0, 1.8, 0.5, 0.4, '$wood2'], [0.15, 0.45, 0.4, 1.7, 0.08, 0.9, '#15181f', { screen: 'S', slot: 'tv', draw: 'tv' }]],
    spots: [],
  },
  bookshelf: {
    name: 'Bookshelf', icon: '📚', cat: 'Lounge', w: 2, h: 1,
    parts: [[0.02, 0.1, 0, 1.96, 0.55, 1.7, '$wood', { draw: 'books' }]],
    spots: [{ x: 0, y: 1, face: 'N', act: 'read', pose: 'stand' }],
  },
  fishtank: {
    name: 'Fish tank', icon: '🐠', cat: 'Lounge', w: 2, h: 1,
    parts: [[0.05, 0.15, 0, 1.9, 0.7, 0.5, '$wood2'], [0.08, 0.18, 0.5, 1.84, 0.64, 0.7, 'rgba(90,180,230,0.55)', { draw: 'fish', left: 'rgba(90,180,230,0.55)', right: 'rgba(70,160,210,0.6)', top: 'rgba(160,220,250,0.5)' }]],
    spots: [{ x: 0, y: 1, face: 'N', act: 'watch', pose: 'stand' }, { x: 1, y: 1, face: 'N', act: 'watch', pose: 'stand' }],
  },
  barcounter: {
    name: 'Bar counter', icon: '🍸', cat: 'Kitchen', w: 4, h: 1,
    parts: [[0, 0.05, 0, 4, 0.8, 0.85, '$wood2'], [-0.05, 0, 0.85, 4.1, 1, 0.08, '#2b2b33', { top: '#3a3a44' }], [0.4, 0.3, 0.93, 0.12, 0.12, 0.25, '#7fd1a8'], [2.7, 0.45, 0.93, 0.14, 0.14, 0.2, '#e9a23b'], [3.4, 0.2, 0.93, 0.1, 0.1, 0.3, '#c0392b']],
    spots: row(4, 1, 'N', 'drink', 'sit', 'stool'),
  },
  bottleshelf: {
    name: 'Bottle shelf', icon: '🍾', cat: 'Kitchen', w: 3, h: 1,
    parts: [[0, 0.3, 0, 3, 0.5, 1.6, '$wood2', { draw: 'bottles' }]],
    spots: [],
  },
  coffee: {
    name: 'Coffee machine', icon: '☕', cat: 'Kitchen', w: 1, h: 1,
    parts: [[0.05, 0.1, 0, 0.9, 0.8, 0.8, '$wood'], [0.2, 0.25, 0.8, 0.6, 0.5, 0.6, '#c9ced6'], [0.35, 0.72, 0.95, 0.3, 0.06, 0.12, '#2a2f3a'], [0.42, 0.5, 0.82, 0.16, 0.16, 0.12, '#f4efe6']],
    spots: [{ x: 0, y: 1, face: 'N', act: 'coffee', pose: 'stand' }],
  },
  vending: {
    name: 'Vending machine', icon: '🥤', cat: 'Kitchen', w: 1, h: 1,
    parts: [[0.05, 0.1, 0, 0.9, 0.8, 1.7, '$accent'], [0.15, 0.88, 0.5, 0.55, 0.04, 1.05, '#bfe6ff', { draw: 'snacks' }]],
    spots: [{ x: 0, y: 1, face: 'N', act: 'snack', pose: 'stand' }],
  },
  fridge: {
    name: 'Fridge', icon: '🧊', cat: 'Kitchen', w: 1, h: 1,
    parts: [[0.08, 0.1, 0, 0.84, 0.8, 1.75, '#eef1f5'], [0.75, 0.9, 0.8, 0.06, 0.03, 0.5, '#9aa4b1']],
    spots: [{ x: 0, y: 1, face: 'N', act: 'snack', pose: 'stand' }],
  },
  cooler: {
    name: 'Water cooler', icon: '🚰', cat: 'Kitchen', w: 1, h: 1,
    parts: [[0.25, 0.25, 0, 0.5, 0.5, 0.8, '#eef1f5'], [0.3, 0.3, 0.8, 0.4, 0.4, 0.5, 'rgba(120,190,255,0.7)', { top: 'rgba(170,215,255,0.8)' }]],
    spots: [{ x: 0, y: 1, face: 'N', act: 'chat', pose: 'stand' }, { x: 1, y: 0, face: 'W', act: 'chat', pose: 'stand' }],
  },
  cafetable: {
    name: 'Café table', icon: '🍰', cat: 'Kitchen', w: 1, h: 1,
    parts: [[0.44, 0.44, 0, 0.12, 0.12, 0.55, '$metal'], [0.12, 0.12, 0.55, 0.76, 0.76, 0.05, '$wood']],
    spots: [{ x: -1, y: 0, face: 'E', act: 'chat', pose: 'sit', chair: 'stool' }, { x: 1, y: 0, face: 'W', act: 'chat', pose: 'sit', chair: 'stool' }],
  },
  roundtable: {
    name: 'Huddle table', icon: '🗣️', cat: 'Review', w: 2, h: 2,
    parts: [[0.9, 0.9, 0, 0.2, 0.2, 0.5, '$metal'], [0.15, 0.15, 0.5, 1.7, 1.7, 0.07, '$wood']],
    spots: [{ x: -1, y: 0, face: 'E', act: 'chat', pose: 'sit', chair: 'office' }, { x: 2, y: 1, face: 'W', act: 'chat', pose: 'sit', chair: 'office' }, { x: 1, y: -1, face: 'S', act: 'chat', pose: 'sit', chair: 'office' }, { x: 0, y: 2, face: 'N', act: 'chat', pose: 'sit', chair: 'office' }],
  },
  plant: {
    name: 'Plant', icon: '🪴', cat: 'Decor', w: 1, h: 1,
    parts: [[0.3, 0.3, 0, 0.4, 0.4, 0.35, '#c46a3c', { draw: 'plant' }]],
    spots: [],
  },
  tree: {
    name: 'Big plant', icon: '🌿', cat: 'Decor', w: 1, h: 1,
    parts: [[0.25, 0.25, 0, 0.5, 0.5, 0.45, '#e8e2d6', { draw: 'bigplant' }]],
    spots: [],
  },
  lamp: {
    name: 'Floor lamp', icon: '💡', cat: 'Decor', w: 1, h: 1,
    parts: [[0.35, 0.35, 0, 0.3, 0.3, 0.05, '#333'], [0.47, 0.47, 0.05, 0.06, 0.06, 1.3, '#444'], [0.28, 0.28, 1.3, 0.44, 0.44, 0.3, '#f6e7b8', { draw: 'lamp' }]],
    spots: [], walkable: false,
  },
  rug: {
    name: 'Rug', icon: '🟥', cat: 'Decor', w: 3, h: 2, flat: true, walkable: true,
    parts: [[0.05, 0.05, 0, 2.9, 1.9, 0.01, '$rug', { draw: 'rug' }]],
    spots: [],
  },
  rugsmall: {
    name: 'Small rug', icon: '🟫', cat: 'Decor', w: 2, h: 2, flat: true, walkable: true,
    parts: [[0.05, 0.05, 0, 1.9, 1.9, 0.01, '$fabric2', { draw: 'rug' }]],
    spots: [],
  },
  doormat: {
    name: 'Welcome mat', icon: '🚪', cat: 'Decor', w: 2, h: 1, flat: true, walkable: true,
    parts: [[0.05, 0.1, 0, 1.9, 0.8, 0.01, '#6b4f3a', { draw: 'welcome' }]],
    spots: [],
  },
};
export const CATEGORIES = ['Work', 'Review', 'Fun', 'Lounge', 'Kitchen', 'Decor'];

// ---------------------------------------------------------------- rotation
export function footprint(f) {
  const d = CATALOG[f.type];
  return (f.r || 0) % 2 ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}
const FACES = ['N', 'E', 'S', 'W'];
export const rotFace = (face, r) => FACES[(FACES.indexOf(face) + r) % 4];
function rotTile(x, y, W, H, r) {
  for (let i = 0; i < r; i++) { [x, y] = [H - 1 - y, x]; [W, H] = [H, W]; }
  return [x, y];
}
function rotPt(x, y, W, H, r) {
  for (let i = 0; i < r; i++) { [x, y] = [H - y, x]; [W, H] = [H, W]; }
  return [x, y];
}
function rotRect(x, y, w, h, W, H, r) {
  for (let i = 0; i < r; i++) { [x, y, w, h] = [H - y - h, x, h, w]; [W, H] = [H, W]; }
  return [x, y, w, h];
}

// World-space spots for a placed item.
export function spotsOf(f) {
  const d = CATALOG[f.type], r = f.r || 0;
  return d.spots.map((s, i) => {
    const [lx, ly] = rotTile(s.x, s.y, d.w, d.h, r);
    return { ...s, x: f.x + lx, y: f.y + ly, face: rotFace(s.face, r), fid: f.id, idx: i, key: f.id + ':' + i, inside: !!d.seatInside };
  });
}

// Pre-rotate parts into world space once per layout change.
export function compile(f) {
  const d = CATALOG[f.type], r = f.r || 0;
  const parts = d.parts.map((p) => {
    const [x, y, w, h] = rotRect(p[0], p[1], p[3], p[4], d.w, d.h, r);
    const o = p[7] || {};
    return { x: f.x + x, y: f.y + y, z: p[2], w, h, d: p[5], c: p[6], o, face: o.screen ? rotFace(o.screen, r) : null };
  });
  parts.sort((a, b) => (a.x + a.w / 2 + a.y + a.h / 2) - (b.x + b.w / 2 + b.y + b.h / 2) || a.z - b.z);
  const fp = footprint(f);
  const P = (lx, ly, lz = 0) => { const [x, y] = rotPt(lx, ly, d.w, d.h, r); return iso(f.x + x, f.y + y, lz); };
  return { parts, fp, P };
}

// ---------------------------------------------------------------- drawing
function resolve(c, theme) {
  if (typeof c !== 'string' || c[0] !== '$') return c;
  return theme[c.slice(1)] || '#888';
}

export function drawFurniture(ctx, f, cf, theme, env) {
  for (const p of cf.parts) {
    const color = resolve(p.c, theme);
    const top = p.o.top === 'lighter' ? shade(color, 0.12) : resolve(p.o.top, theme);
    box(ctx, p.x, p.y, p.z, p.w, p.h, p.d, color, { top, left: resolve(p.o.left, theme), right: resolve(p.o.right, theme) });
    if (p.o.screen && (p.face === 'S' || p.face === 'E')) {
      const on = env.screenOn(f, p.o.slot);
      const pts = faceQuad(ctx, p.x, p.y, p.z, p.w, p.h, p.d, p.face, 0.05, on ? (theme.night ? '#3cc8ff' : '#5ab8f0') : '#0f1218');
      if (on) drawScreenContent(ctx, pts, p, env, f);
    }
    if (p.o.draw) DECOR[p.o.draw] && DECOR[p.o.draw](ctx, p, env, theme, f, cf);
  }
}

function drawScreenContent(ctx, pts, p, env, f) {
  const [a, b, , d] = pts;
  const t = env.t;
  ctx.save();
  ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.clip();
  const ux = (b[0] - a[0]), uy = (b[1] - a[1]), vx = (d[0] - a[0]), vy = (d[1] - a[1]);
  if (p.o.slot === 'tv') {
    const hue = (t * 40) % 360;
    ctx.fillStyle = `hsl(${hue},70%,55%)`; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    const k = (Math.sin(t * 2) + 1) / 2;
    ctx.beginPath(); ctx.arc(a[0] + ux * k + vx * 0.5, a[1] + uy * k + vy * 0.5, 4, 0, 7); ctx.fill();
  } else if (p.o.slot === 'game') {
    ctx.fillStyle = '#111'; ctx.fill();
    for (let i = 0; i < 4; i++) { ctx.fillStyle = ['#ff3d8b', '#3df2ff', '#ffe23d', '#7cff6b'][i]; const k = ((t * 0.7 + i * 0.25) % 1); ctx.fillRect(a[0] + ux * k + vx * (0.2 + i * 0.18), a[1] + uy * k + vy * (0.2 + i * 0.18), 3, 3); }
  } else if (p.o.slot === 'pr') {
    // drawn by DECOR.prscreen
  } else {
    // code lines scrolling
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1;
    const seed = (f.x * 7 + f.y * 13 + (p.o.slot || 0) * 5);
    const off = (t * 1.4 + seed) % 1;
    for (let i = 0; i < 6; i++) {
      const v = 0.12 + i * 0.15 - off * 0.15;
      if (v < 0.05 || v > 0.95) continue;
      const len = 0.25 + ((seed * 31 + i * 17 + Math.floor(t * 1.4 + seed)) % 7) / 10;
      const ind = ((i + seed) % 3) * 0.08;
      ctx.beginPath();
      ctx.moveTo(a[0] + ux * (0.1 + ind) + vx * v, a[1] + uy * (0.1 + ind) + vy * v);
      ctx.lineTo(a[0] + ux * Math.min(0.92, 0.1 + ind + len) + vx * v, a[1] + uy * Math.min(0.92, 0.1 + ind + len) + vy * v);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const DECOR = {
  pool(ctx, p, env) {
    const cols = ['#fff', '#f4d03f', '#2e86de', '#e74c3c', '#8e44ad', '#e67e22', '#111', '#27ae60'];
    for (let i = 0; i < 8; i++) {
      const bx = p.x + p.w * (0.25 + ((i * 37) % 50) / 100), by = p.y + p.h * (0.25 + ((i * 53) % 50) / 100);
      const [sx, sy] = iso(bx, by, p.z + 0.04);
      ellipse(ctx, sx, sy, 2.6, 2, cols[i]);
    }
    for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1]]) {
      const [sx, sy] = iso(p.x + p.w * cx, p.y + p.h * cy, p.z + 0.02); ellipse(ctx, sx, sy, 3.5, 2.2, '#111');
    }
  },
  foos(ctx, p) {
    ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1.5;
    const across = p.w > p.h;
    for (let i = 1; i < 6; i++) {
      const k = i / 6;
      const [a, b] = across ? [iso(p.x + p.w * k, p.y - 0.1, p.z + p.d + 0.05), iso(p.x + p.w * k, p.y + p.h + 0.1, p.z + p.d + 0.05)]
        : [iso(p.x - 0.1, p.y + p.h * k, p.z + p.d + 0.05), iso(p.x + p.w + 0.1, p.y + p.h * k, p.z + p.d + 0.05)];
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ellipse(ctx, mid[0], mid[1], 2.5, 2.5, i % 2 ? '#e74c3c' : '#2e86de');
    }
  },
  pingpong(ctx, p, env) {
    const [a, b] = p.w > p.h ? [iso(p.x + p.w / 2, p.y, p.z + p.d), iso(p.x + p.w / 2, p.y + p.h, p.z + p.d)] : [iso(p.x, p.y + p.h / 2, p.z + p.d), iso(p.x + p.w, p.y + p.h / 2, p.z + p.d)];
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    if (env.busy) {
      const k = (Math.sin(env.t * 4) + 1) / 2;
      const [sx, sy] = p.w > p.h ? iso(p.x + p.w * (0.15 + 0.7 * k), p.y + p.h * 0.5, p.z + 0.4 + Math.abs(Math.sin(env.t * 8)) * 0.3) : iso(p.x + p.w * 0.5, p.y + p.h * (0.15 + 0.7 * k), p.z + 0.4 + Math.abs(Math.sin(env.t * 8)) * 0.3);
      ellipse(ctx, sx, sy, 2.2, 2.2, '#fff');
    }
  },
  whiteboard(ctx, p, env) {
    const pts = faceQuad(ctx, p.x, p.y, p.z, p.w, p.h, p.d, p.w > p.h ? 'S' : 'E', 0.08, '#ffffff');
    const [a, b, , d] = pts;
    const L = (u0, v0, u1, v1, c) => { ctx.strokeStyle = c; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(a[0] + (b[0] - a[0]) * u0 + (d[0] - a[0]) * v0, a[1] + (b[1] - a[1]) * u0 + (d[1] - a[1]) * v0); ctx.lineTo(a[0] + (b[0] - a[0]) * u1 + (d[0] - a[0]) * v1, a[1] + (b[1] - a[1]) * u1 + (d[1] - a[1]) * v1); ctx.stroke(); };
    L(0.08, 0.2, 0.35, 0.2, '#2e86de'); L(0.08, 0.35, 0.28, 0.35, '#2e86de'); L(0.45, 0.25, 0.6, 0.6, '#e74c3c'); L(0.6, 0.6, 0.85, 0.3, '#e74c3c'); L(0.1, 0.7, 0.4, 0.7, '#27ae60');
  },
  prscreen(ctx, p, env) {
    if (!(p.face === 'S' || p.face === 'E')) return;
    const alarm = env.ciFailing && Math.sin(env.t * 5) > 0;
    const pts = faceQuad(ctx, p.x, p.y, p.z, p.w, p.h, p.d, p.face, 0.08, alarm ? '#4a1018' : '#0d1b2a');
    const [a, b, , d] = pts;
    const at = (u, v) => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v];
    const prs = env.prs || [];
    // rows as colored bars (keeps it legible at any zoom)
    for (let i = 0; i < 4; i++) {
      const pr = prs[i];
      const v = 0.18 + i * 0.2;
      const [x0, y0] = at(0.06, v), [x1, y1] = at(pr ? 0.25 + (pr.len || 0.5) * 0.6 : 0.3, v);
      ctx.strokeStyle = pr ? pr.color : 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    const [lx, ly] = at(0.88, 0.2);
    ellipse(ctx, lx, ly, 3, 3, env.ciFailing ? (alarm ? '#ff4d5e' : '#5a1520') : Math.sin(env.t * 3) > 0 ? '#4cd964' : '#1d6b33');
  },
  scanner(ctx, p, env) {
    const k = (env.t * 0.8) % 1;
    const [a] = [iso(p.x + 0.2, p.y + p.h * k, 0.2)];
    const [b] = [iso(p.x + 0.8, p.y + p.h * k, 0.2)];
    const [c] = [iso(p.x + 0.8, p.y + p.h * k, 1.5)];
    const [d] = [iso(p.x + 0.2, p.y + p.h * k, 1.5)];
    poly(ctx, [a, b, c, d], 'rgba(255,60,60,0.18)');
    const [lx, ly] = iso(p.x + 0.5, p.y + p.h, p.z + 0.1);
    ellipse(ctx, lx, ly, 2.5, 2.5, Math.sin(env.t * 2) > 0 ? '#4cd964' : '#ff3b30');
  },
  leds(ctx, p, env) {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 3; c++) {
      const on = Math.sin(env.t * (3 + c) + r * 1.7 + p.x * 3) > 0.2;
      const [sx, sy] = iso(p.x + 0.2 + c * 0.22, p.y + p.h, 0.25 + r * 0.22);
      ctx.fillStyle = on ? (c === 2 ? '#ffb02e' : '#38f27a') : '#1b3324';
      ctx.fillRect(sx - 1.2, sy - 1, 2.4, 2);
    }
  },
  plant(ctx, p, env, theme) { leaves(ctx, p.x + p.w / 2, p.y + p.h / 2, p.z + p.d, 0.38, theme.plant, env.t, 7); },
  bigplant(ctx, p, env, theme) { leaves(ctx, p.x + p.w / 2, p.y + p.h / 2, p.z + p.d, 0.55, theme.plant, env.t, 12, 1.2); },
  lamp(ctx, p, env, theme) {
    if (!theme.night) return;
    const [sx, sy] = iso(p.x + p.w / 2, p.y + p.h / 2, 0);
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 70);
    g.addColorStop(0, 'rgba(255,220,150,0.35)'); g.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(sx, sy, 70, 35, 0, 0, 7); ctx.fill();
  },
  rug(ctx, p, env, theme) {
    const inset = 0.18;
    const pts = [iso(p.x + inset, p.y + inset, 0.012), iso(p.x + p.w - inset, p.y + inset, 0.012), iso(p.x + p.w - inset, p.y + p.h - inset, 0.012), iso(p.x + inset, p.y + p.h - inset, 0.012)];
    poly(ctx, pts, null, 'rgba(255,255,255,0.45)', 1.5);
  },
  welcome(ctx, p) {
    const [sx, sy] = iso(p.x + p.w / 2, p.y + p.h / 2, 0.02);
    ctx.save(); ctx.translate(sx, sy); ctx.transform(1, p.w > p.h ? 0.5 : -0.5, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(255,240,220,0.85)'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('WELCOME', 0, 0); ctx.restore();
  },
  books(ctx, p) {
    const cols = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#d35400'];
    const along = p.w >= p.h;
    for (let s = 0; s < 3; s++) for (let i = 0; i < 9; i++) {
      const k = 0.06 + i * 0.1;
      const z = 0.15 + s * 0.52;
      const h = 0.3 + ((i * 7 + s * 3) % 4) * 0.04;
      const pts = along
        ? [iso(p.x + p.w * k, p.y + p.h, z + h), iso(p.x + p.w * (k + 0.08), p.y + p.h, z + h), iso(p.x + p.w * (k + 0.08), p.y + p.h, z), iso(p.x + p.w * k, p.y + p.h, z)]
        : [iso(p.x + p.w, p.y + p.h * k, z + h), iso(p.x + p.w, p.y + p.h * (k + 0.08), z + h), iso(p.x + p.w, p.y + p.h * (k + 0.08), z), iso(p.x + p.w, p.y + p.h * k, z)];
      poly(ctx, pts, cols[(i + s * 2) % cols.length]);
    }
  },
  bottles(ctx, p) {
    const cols = ['#7fd1a8', '#e9a23b', '#c0392b', '#8e6e4f', '#bfe6ff', '#6b8e23'];
    const along = p.w >= p.h;
    for (let s = 0; s < 3; s++) for (let i = 0; i < 10; i++) {
      const k = 0.05 + i * 0.095, z = 0.12 + s * 0.5;
      const [sx, sy] = along ? iso(p.x + p.w * k, p.y + p.h, z) : iso(p.x + p.w, p.y + p.h * k, z);
      ctx.fillStyle = cols[(i * 3 + s) % cols.length];
      ctx.fillRect(sx - 2, sy - 12, 4, 12); ctx.fillRect(sx - 1, sy - 16, 2, 4);
    }
  },
  snacks(ctx, p) {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const [sx, sy] = iso(p.x + 0.15 + c * 0.2, p.y + p.h, p.z + 0.15 + r * 0.24);
      ctx.fillStyle = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff'][(r + c) % 4];
      ctx.fillRect(sx - 3, sy - 4, 6, 5);
    }
  },
  jukebox(ctx, p, env) {
    const [sx, sy] = iso(p.x + p.w / 2, p.y + p.h, p.z + p.d + 0.6);
    ctx.save();
    ctx.fillStyle = `hsl(${(env.t * 90) % 360},90%,60%)`;
    ctx.font = '12px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(['♪', '♫', '♬'][Math.floor(env.t * 2) % 3], sx + Math.sin(env.t * 2) * 6, sy - 10 - (env.t * 10) % 12);
    ctx.restore();
  },
  dart(ctx, p) {
    const [sx, sy] = iso(p.x + p.w / 2, p.y + p.h, p.z + p.d / 2);
    for (const [r, c] of [[11, '#222'], [9, '#e74c3c'], [6, '#f4efe6'], [3, '#27ae60'], [1.2, '#e74c3c']]) ellipse(ctx, sx, sy, r * 0.8, r, c);
  },
  beanbag(ctx, p, env, theme) {
    const [sx, sy] = iso(p.x + p.w / 2, p.y + p.h / 2, 0);
    const c = resolve('$fabric2', theme);
    ellipse(ctx, sx, sy - 6, 22, 14, shade(c, -0.15));
    ellipse(ctx, sx, sy - 10, 18, 11, c);
  },
  tv(ctx, p, env) { },
  fish(ctx, p, env) {
    for (let i = 0; i < 4; i++) {
      const k = (Math.sin(env.t * 0.6 + i * 1.7) + 1) / 2;
      const [sx, sy] = p.w > p.h ? iso(p.x + 0.2 + k * (p.w - 0.4), p.y + p.h * 0.7, p.z + 0.2 + i * 0.12) : iso(p.x + p.w * 0.7, p.y + 0.2 + k * (p.h - 0.4), p.z + 0.2 + i * 0.12);
      ctx.fillStyle = ['#ff8c42', '#ffd23f', '#ee4266', '#3bceac'][i];
      ctx.beginPath(); ctx.ellipse(sx, sy, 4, 2.4, 0, 0, 7); ctx.fill();
      ctx.beginPath(); const dir = Math.cos(env.t * 0.6 + i * 1.7) > 0 ? -1 : 1; ctx.moveTo(sx + 4 * dir, sy); ctx.lineTo(sx + 7 * dir, sy - 2.5); ctx.lineTo(sx + 7 * dir, sy + 2.5); ctx.fill();
    }
  },
};

function leaves(ctx, cx, cy, z, r, color, t, n, tall = 0.9) {
  const [bx, by] = iso(cx, cy, z);
  const R = r * 34;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.sin(t * 0.8 + i) * 0.05;
    const dist = R * (0.3 + ((i * 37) % 10) / 14);
    const h = R * tall * (0.6 + ((i * 13) % 7) / 10);
    ellipse(ctx, bx + Math.cos(a) * dist * 0.8, by - h + Math.sin(a) * dist * 0.35, R * 0.42, R * 0.28, i % 2 ? color : shade(color, 0.15));
  }
  ellipse(ctx, bx, by - R * tall * 1.15, R * 0.4, R * 0.3, shade(color, 0.22));
}

// Chairs and stools are drawn as their own depth-sorted objects.
export function drawChair(ctx, s, theme) {
  const x = s.x, y = s.y;
  if (s.chair === 'stool') {
    box(ctx, x + 0.45, y + 0.45, 0, 0.1, 0.1, 0.5, '#555');
    box(ctx, x + 0.28, y + 0.28, 0.5, 0.44, 0.44, 0.06, theme.fabric2 || '#c33');
    return;
  }
  const seat = theme.fabric || '#345';
  box(ctx, x + 0.45, y + 0.45, 0, 0.1, 0.1, 0.3, '#3a3f4a');
  box(ctx, x + 0.22, y + 0.22, 0.3, 0.56, 0.56, 0.08, seat);
  // backrest on the side the sitter's back faces
  const back = { N: [x + 0.22, y + 0.72, 0.56, 0.08], S: [x + 0.22, y + 0.2, 0.56, 0.08], E: [x + 0.2, y + 0.22, 0.08, 0.56], W: [x + 0.72, y + 0.22, 0.08, 0.56] }[s.face];
  // A backrest that would cover the sitter is drawn short.
  const tall = s.face === 'S' || s.face === 'E';
  box(ctx, back[0], back[1], 0.38, back[2], back[3], tall ? 0.45 : 0.22, shade(seat, -0.1));
}
