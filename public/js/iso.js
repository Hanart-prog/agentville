// Isometric projection + primitive drawing helpers.
export const TW = 64, TH = 32, ZH = 34;

export function iso(x, y, z = 0) {
  return [(x - y) * TW / 2, (x + y) * TH / 2 - z * ZH];
}
export function unIso(sx, sy, z = 0) {
  sy += z * ZH;
  const a = sx / (TW / 2), b = sy / (TH / 2);
  return [(a + b) / 2, (b - a) / 2];
}

const shadeCache = new Map();
export function shade(color, amt) {
  if (!color || color[0] !== '#') return color;
  const key = color + amt;
  let v = shadeCache.get(key);
  if (v) return v;
  let c = color.slice(1);
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  const n = parseInt(c, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  v = `rgb(${r | 0},${g | 0},${b | 0})`;
  shadeCache.set(key, v);
  return v;
}

export function poly(ctx, pts, fill, stroke, lw = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

// Axis-aligned box in grid space. Draws the three faces a viewer can see.
export function box(ctx, x, y, z, w, h, d, color, o = {}) {
  const top = o.top || color;
  const z1 = z + d;
  const L = [iso(x, y + h, z1), iso(x + w, y + h, z1), iso(x + w, y + h, z), iso(x, y + h, z)];
  const R = [iso(x + w, y, z1), iso(x + w, y + h, z1), iso(x + w, y + h, z), iso(x + w, y, z)];
  const T = [iso(x, y, z1), iso(x + w, y, z1), iso(x + w, y + h, z1), iso(x, y + h, z1)];
  const edge = o.edge === undefined ? 'rgba(0,0,0,0.18)' : o.edge;
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  if (d > 0) {
    poly(ctx, L, o.left || shade(color, -0.14), edge, 0.6);
    poly(ctx, R, o.right || shade(color, -0.3), edge, 0.6);
  }
  poly(ctx, T, top, edge, 0.6);
  if (o.alpha !== undefined) ctx.globalAlpha = 1;
}

// Flat quad on a box face, e.g. a screen. face: 'S' (+y side) or 'E' (+x side) or 'T'
export function faceQuad(ctx, x, y, z, w, h, d, face, inset, fill) {
  const i = inset;
  let pts;
  if (face === 'S') pts = [iso(x + i, y + h, z + d - i), iso(x + w - i, y + h, z + d - i), iso(x + w - i, y + h, z + i), iso(x + i, y + h, z + i)];
  else if (face === 'E') pts = [iso(x + w, y + i, z + d - i), iso(x + w, y + h - i, z + d - i), iso(x + w, y + h - i, z + i), iso(x + w, y + i, z + i)];
  else pts = [iso(x + i, y + i, z + d), iso(x + w - i, y + i, z + d), iso(x + w - i, y + h - i, z + d), iso(x + i, y + h - i, z + d)];
  poly(ctx, pts, fill);
  return pts;
}

export function ellipse(ctx, x, y, rx, ry, fill, stroke) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Seeded random so procedural scenery is stable between frames.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}
export function hashStr(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
