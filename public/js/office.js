// The office scene: floor, walls, furniture and depth-sorted drawing.
import { iso, box, poly, shade } from './iso.js';
import { CATALOG, compile, drawFurniture, drawChair, footprint } from './furniture.js';
import { W, H, ROOMS, wallPieces, Nav, roomAt } from './world.js';
import { THEMES } from './themes.js';

export class Office {
  constructor(layout, themeId) {
    this.walls = wallPieces();
    this.setLayout(layout);
    this.setTheme(themeId);
  }
  setTheme(id) { this.themeId = Object.prototype.hasOwnProperty.call(THEMES, id) ? id : 'hq'; this.theme = THEMES[this.themeId]; }
  setLayout(layout) {
    this.layout = layout;
    this.items = layout.items.filter((f) => CATALOG[f.type]);
    this.recompile();
  }
  recompile() {
    this.compiled = new Map(this.items.map((f) => [f.id, compile(f)]));
    if (this.nav) this.nav.rebuild(this.items); else this.nav = new Nav(this.items);
  }
  find(id) { return this.items.find((f) => f.id === id); }
  itemAt(gx, gy) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i], { w, h } = footprint(f);
      if (gx >= f.x && gx < f.x + w && gy >= f.y && gy < f.y + h && !CATALOG[f.type].flat) return f;
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i], { w, h } = footprint(f);
      if (gx >= f.x && gx < f.x + w && gy >= f.y && gy < f.y + h) return f;
    }
    return null;
  }

  drawBackground(ctx, w, h, t) { this.theme.bg(ctx, w, h, t); }

  drawFloor(ctx) {
    const th = this.theme;
    // platform slab
    const D = -0.7;
    poly(ctx, [iso(W, 0, 0), iso(W, H, 0), iso(W, H, D), iso(W, 0, D)], shade(th.slab, -0.25));
    poly(ctx, [iso(0, H, 0), iso(W, H, 0), iso(W, H, D), iso(0, H, D)], shade(th.slab, -0.08));
    // tiles
    for (const r of ROOMS) {
      const [a, b] = th.floor[r.id];
      for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) {
        poly(ctx, [iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)], (x + y) % 2 ? a : b);
      }
    }
    // labels painted on the floor
    for (const r of ROOMS) {
      const [ox, oy] = iso(r.x + 0.55, r.y + 0.7);
      ctx.save();
      ctx.transform(1, 0.5, -1, 0.5, ox, oy);
      ctx.fillStyle = th.labels;
      ctx.font = 'bold 21px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(`${r.icon}  ${r.name.toUpperCase()}`, 0, 0);
      ctx.restore();
    }
  }

  drawBackWalls(ctx, t) {
    const th = this.theme, T = 0.14, HGT = 2.6;
    // wall along y=0 (runs in x)
    box(ctx, -T, -T, 0, W + T, T, 0.28, th.wall);
    box(ctx, -T, -T, 0, T, H + T, 0.28, th.wall);
    poly(ctx, [iso(0, 0, 0.28), iso(W, 0, 0.28), iso(W, 0, HGT), iso(0, 0, HGT)], th.glass);
    poly(ctx, [iso(0, 0, 0.28), iso(0, H, 0.28), iso(0, H, HGT), iso(0, 0, HGT)], th.glass);
    ctx.strokeStyle = th.frame; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 2) { const [a, b] = iso(x, 0, 0.28), [c, d] = iso(x, 0, HGT); ctx.moveTo(a, b); ctx.lineTo(c, d); }
    for (let y = 0; y <= H; y += 2) { const [a, b] = iso(0, y, 0.28), [c, d] = iso(0, y, HGT); ctx.moveTo(a, b); ctx.lineTo(c, d); }
    ctx.stroke();
    box(ctx, -T, -T, HGT, W + T, T, 0.12, th.frame);
    box(ctx, -T, -T, HGT, T, H + T, 0.12, th.frame);
    // window glare
    ctx.save(); ctx.globalAlpha = 0.12; ctx.strokeStyle = '#fff'; ctx.lineWidth = 6;
    for (let x = 1; x < W; x += 6) { const [a, b] = iso(x, 0, 0.6), [c, d] = iso(x + 1.2, 0, 2.2); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
    ctx.restore();
  }

  // Collects everything that needs depth sorting. `extra` are actors etc.
  drawables(env, extra = []) {
    const th = this.theme;
    const list = [];
    for (const f of this.items) {
      const d = CATALOG[f.type], cf = this.compiled.get(f.id);
      if (d.flat) continue;
      list.push({ x0: f.x, y0: f.y, x1: f.x + cf.fp.w, y1: f.y + cf.fp.h, layer: 1, draw: (ctx) => {
        if (env.selected === f.id) ctx.globalAlpha = 0.85;
        drawFurniture(ctx, f, cf, th, { ...env, busy: env.busyItems && env.busyItems.has(f.id) });
        ctx.globalAlpha = 1;
      } });
    }
    for (const s of this.nav.spots) {
      if (!s.chair) continue;
      list.push({ x0: s.x + 0.2, y0: s.y + 0.2, x1: s.x + 0.8, y1: s.y + 0.8, layer: 1, draw: (ctx) => drawChair(ctx, s, th) });
    }
    for (const p of this.walls) {
      const vertical = p.x0 === p.x1;
      const x0 = vertical ? p.x0 - 0.05 : p.x0, y0 = vertical ? p.y0 : p.y0 - 0.05;
      const w = vertical ? 0.1 : 1, h = vertical ? 1 : 0.1;
      list.push({ x0, y0, x1: x0 + w, y1: y0 + h, layer: 1, draw: (ctx) => {
        box(ctx, x0, y0, 0, w, h, 0.18, th.wall);
        box(ctx, x0, y0, 0.18, w, h, 0.95, th.partition, { top: th.frame, left: th.partition, right: th.partition, edge: 'rgba(255,255,255,0.25)' });
      } });
    }
    return list.concat(extra);
  }

  draw(ctx, env, extra) {
    this.drawFloor(ctx);
    this.drawBackWalls(ctx, env.t);
    // flat things first
    for (const f of this.items) if (CATALOG[f.type].flat) drawFurniture(ctx, f, this.compiled.get(f.id), this.theme, env);
    const list = this.drawables(env, extra);
    list.sort(depthCompare);
    for (const d of list) d.draw(ctx);
  }
}

// a is drawn before b when a sits behind b.
export function depthCompare(a, b) {
  const xs = a.x1 <= b.x0 + 1e-6 ? -1 : b.x1 <= a.x0 + 1e-6 ? 1 : 0;
  const ys = a.y1 <= b.y0 + 1e-6 ? -1 : b.y1 <= a.y0 + 1e-6 ? 1 : 0;
  if (xs && ys && xs === ys) return xs;
  if (xs && !ys) return xs;
  if (ys && !xs) return ys;
  if (!xs && !ys) {
    if (a.layer !== b.layer) return a.layer - b.layer;
  }
  return (a.x0 + a.x1 + a.y0 + a.y1) - (b.x0 + b.x1 + b.y0 + b.y1);
}

export { roomAt };
