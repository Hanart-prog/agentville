// Floor plan: rooms, partition walls with doorways, default furniture, pathfinding.
import { CATALOG, footprint, spotsOf } from './furniture.js';

export const W = 34, H = 24;
export const ENTRY = { x: 18, y: 23 };

export const ROOMS = [
  { id: 'main', name: 'Main Workspace', icon: '💻', x: 0, y: 0, w: 20, h: 13 },
  { id: 'review', name: 'Review & Security', icon: '🛡️', x: 20, y: 0, w: 14, h: 13 },
  { id: 'lounge', name: 'Lounge', icon: '🛋️', x: 0, y: 13, w: 12, h: 11 },
  { id: 'rec', name: 'Rec Room', icon: '🎱', x: 12, y: 13, w: 12, h: 11 },
  { id: 'bar', name: 'Bar & Café', icon: '🍹', x: 24, y: 13, w: 10, h: 11 },
];
export function roomAt(x, y) {
  x = Math.floor(x); y = Math.floor(y);
  return ROOMS.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || null;
}

// Partition walls along grid lines. `x:` walls run along y; `y:` walls run along x.
export const WALLS = [
  { x: 20, from: 0, to: 13, doors: [[5, 8]] },
  { y: 13, from: 0, to: 34, doors: [[4, 7], [15, 18], [25, 28]] },
  { x: 12, from: 13, to: 24, doors: [[17, 20]] },
  { x: 24, from: 13, to: 24, doors: [[17, 20]] },
];
const inDoor = (wall, k) => wall.doors.some(([a, b]) => k >= a && k < b);

// unit wall segments for drawing
export function wallPieces() {
  const out = [];
  for (const wl of WALLS) for (let k = wl.from; k < wl.to; k++) {
    if (inDoor(wl, k)) continue;
    if (wl.x !== undefined) out.push({ x0: wl.x, y0: k, x1: wl.x, y1: k + 1 });
    else out.push({ x0: k, y0: wl.y, x1: k + 1, y1: wl.y });
  }
  return out;
}

const blockedEdges = new Set();
for (const wl of WALLS) for (let k = wl.from; k < wl.to; k++) {
  if (inDoor(wl, k)) continue;
  if (wl.x !== undefined) blockedEdges.add(`v${wl.x},${k}`); // between (x-1,k) and (x,k)
  else blockedEdges.add(`h${k},${wl.y}`); // between (k,y-1) and (k,y)
}
export function canStep(x, y, nx, ny) {
  if (nx < 0 || ny < 0 || nx >= W || ny >= H) return false;
  if (nx !== x) return !blockedEdges.has(`v${Math.max(x, nx)},${y}`);
  return !blockedEdges.has(`h${x},${Math.max(y, ny)}`);
}
export function crossesWall(x, y, w, h) {
  for (const wl of WALLS) {
    if (wl.x !== undefined) { if (wl.x > x && wl.x < x + w && y < wl.to && y + h > wl.from) return true; }
    else if (wl.y > y && wl.y < y + h && x < wl.to && x + w > wl.from) return true;
  }
  return false;
}

let nextId = 1;
const F = (type, x, y, r = 0) => ({ id: 'f' + nextId++, type, x, y, r });
export function defaultLayout() {
  nextId = 1;
  const L = [];
  // main workspace
  for (const y of [2, 5, 8]) for (const x of [2, 6, 10, 14]) L.push(F('deskpod', x, y));
  L.push(F('whiteboard', 17, 0), F('standdesk', 17, 4), F('standdesk', 17, 7), F('cooler', 18, 11), F('plant', 0, 0), F('plant', 19, 0), F('tree', 0, 12), F('plant', 0, 6), F('lamp', 13, 12));
  // review & security
  L.push(F('bigscreen', 25, 0), F('conference', 24, 4), F('roundtable', 29, 8), F('serverrack', 31, 0), F('serverrack', 32, 0), F('serverrack', 33, 0),
    F('securitygate', 21, 6), F('plant', 21, 0), F('tree', 33, 12), F('plant', 22, 12), F('whiteboard', 29, 3, 0));
  // lounge
  L.push(F('tv', 2, 14), F('rug', 2, 16), F('couch', 2, 18, 2), F('armchair', 6, 16, 1), F('beanbag', 1, 21), F('beanbag', 3, 21),
    F('nappod', 9, 14), F('nappod', 10, 14), F('bookshelf', 7, 13), F('fishtank', 6, 22), F('plant', 0, 13), F('lamp', 0, 18), F('plant', 11, 23));
  // rec room
  L.push(F('pooltable', 14, 15), F('foosball', 20, 15), F('pingpong', 14, 19), F('arcade', 20, 19), F('arcade', 21, 19), F('dartboard', 12, 13),
    F('jukebox', 23, 13), F('doormat', 17, 22), F('beanbag', 22, 22), F('plant', 12, 23));
  // bar & café
  L.push(F('bottleshelf', 29, 13), F('barcounter', 29, 15), F('coffee', 33, 13), F('fridge', 28, 13), F('vending', 33, 17),
    F('cafetable', 26, 20), F('cafetable', 30, 20), F('plant', 24, 23), F('tree', 33, 23), F('lamp', 24, 13));
  return { version: 1, items: L };
}
export function newId(items) {
  let n = items.length + 1;
  while (items.some((f) => f.id === 'f' + n)) n++;
  return 'f' + n;
}

// ---------------------------------------------------------------- navigation
export class Nav {
  constructor(items) { this.rebuild(items); }
  rebuild(items) {
    this.items = items;
    this.solid = new Uint8Array(W * H);
    for (const f of items) {
      const d = CATALOG[f.type];
      if (!d || d.walkable) continue;
      const { w, h } = footprint(f);
      for (let x = f.x; x < f.x + w; x++) for (let y = f.y; y < f.y + h; y++) if (x >= 0 && y >= 0 && x < W && y < H) this.solid[y * W + x] = 1;
    }
    this.spots = [];
    for (const f of items) {
      if (!CATALOG[f.type]) continue;
      for (const s of spotsOf(f)) {
        if (s.x < 0 || s.y < 0 || s.x >= W || s.y >= H) continue;
        if (!s.inside && this.solid[s.y * W + s.x]) continue;
        s.room = (roomAt(s.x, s.y) || {}).id;
        this.spots.push(s);
      }
    }
  }
  free(x, y) { return x >= 0 && y >= 0 && x < W && y < H && !this.solid[y * W + x]; }
  path(sx, sy, tx, ty) {
    sx = Math.max(0, Math.min(W - 1, Math.round(sx))); sy = Math.max(0, Math.min(H - 1, Math.round(sy)));
    if (sx === tx && sy === ty) return [];
    const N = W * H, start = sy * W + sx, goal = ty * W + tx;
    const g = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const open = [start]; g[start] = 0;
    const hfn = (i) => Math.abs((i % W) - tx) + Math.abs(((i / W) | 0) - ty);
    const f = new Float32Array(N).fill(Infinity); f[start] = hfn(start);
    let guard = 0;
    while (open.length && guard++ < 5000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === goal) break;
      closed[cur] = 1;
      const cx = cur % W, cy = (cur / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (!canStep(cx, cy, nx, ny)) continue;
        const ni = ny * W + nx;
        if (closed[ni]) continue;
        // solid tiles are allowed only as the goal (couches) or when leaving one
        if (this.solid[ni] && ni !== goal) continue;
        const ng = g[cur] + 1 + (dx !== 0 && came[cur] >= 0 && (came[cur] % W) === cx ? 0.05 : 0);
        if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; f[ni] = ng + hfn(ni); if (!open.includes(ni)) open.push(ni); }
      }
    }
    if (came[goal] < 0) return null;
    const out = [];
    for (let i = goal; i !== start; i = came[i]) out.push({ x: i % W, y: (i / W) | 0 });
    return out.reverse();
  }
  randomTileIn(roomId, tries = 60) {
    const r = ROOMS.find((q) => q.id === roomId);
    for (let i = 0; i < tries; i++) {
      const x = r.x + 1 + Math.floor(Math.random() * (r.w - 2)), y = r.y + 1 + Math.floor(Math.random() * (r.h - 2));
      if (this.free(x, y)) return { x, y };
    }
    return { x: r.x + 1, y: r.y + 1 };
  }
}
