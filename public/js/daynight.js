// Day and night follow your clock: golden hour, dusk, then lights on.
import { app } from './main.js';
import { iso, rng } from './iso.js';
import { CATALOG } from './furniture.js';

const params = new URLSearchParams(location.search);
const enabled = () => localStorage.getItem('daynight') !== '0';

export function hourNow() {
  if (params.has('hour')) return Number(params.get('hour'));
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 0 = full day, 1 = full night; `golden` peaks around sunset and sunrise.
export function light(h = hourNow()) {
  const dark = h >= 12 ? smooth(17.5, 20.5, h) : 1 - smooth(5, 7.5, h);
  const golden = Math.max(0, 1 - Math.abs(h - 18.6) / 1.6) + Math.max(0, 1 - Math.abs(h - 6.4) / 1.2) * 0.7;
  return { dark, golden: Math.min(1, golden) };
}

function active() { return enabled() && app.office && !app.office.theme.night; }

function sky(ctx, w, h) {
  if (!active()) return;
  const { dark, golden } = light();
  if (golden > 0.01) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(120,60,140,${0.25 * golden})`);
    g.addColorStop(0.55, `rgba(255,120,60,${0.35 * golden})`);
    g.addColorStop(1, `rgba(255,190,110,${0.3 * golden})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  if (dark > 0.01) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(6,10,32,${0.88 * dark})`);
    g.addColorStop(1, `rgba(18,22,52,${0.7 * dark})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const r = rng(9);
    for (let i = 0; i < 140; i++) {
      const x = r() * w, y = r() * h * 0.6, tw = 0.5 + 0.5 * Math.sin(app.t * (1 + r() * 2) + i);
      ctx.fillStyle = `rgba(255,255,255,${dark * (0.25 + tw * 0.6)})`;
      ctx.fillRect(x, y, 1.4, 1.4);
    }
    ctx.fillStyle = `rgba(250,246,230,${dark})`;
    ctx.beginPath(); ctx.arc(w * 0.16, h * 0.14, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(6,10,32,${dark * 0.95})`;
    ctx.beginPath(); ctx.arc(w * 0.16 + 10, h * 0.14 - 6, 21, 0, Math.PI * 2); ctx.fill();
    // city lights twinkle on in the distance
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = h * (0.7 + r() * 0.22);
      ctx.fillStyle = `rgba(255,${200 + ((i * 13) % 50)},120,${dark * (0.4 + 0.4 * r())})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
}

function glow(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
}

function world(ctx, env) {
  if (!active()) return;
  const { dark, golden } = light();
  if (dark < 0.02 && golden < 0.02) return;
  // dim the whole scene (screen space), then add light back in
  ctx.save();
  ctx.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
  if (golden > 0.02) { ctx.fillStyle = `rgba(255,140,60,${0.12 * golden})`; ctx.fillRect(0, 0, app.w, app.h); }
  if (dark > 0.02) { ctx.fillStyle = `rgba(10,14,40,${0.5 * dark})`; ctx.fillRect(0, 0, app.w, app.h); }
  ctx.restore();
  if (dark < 0.15) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const k = dark;
  for (const f of app.office.items) {
    const d = CATALOG[f.type];
    const [cx, cy] = iso(f.x + d.w / 2, f.y + d.h / 2, 0);
    if (f.type === 'lamp' || f.type === 'bottleshelf' || f.type === 'jukebox') glow(ctx, cx, cy, 95, `rgba(255,190,110,${0.32 * k})`);
    if (f.type === 'deskpod') for (const slot of [0, 1]) {
      if (!env.screenOn(f, slot)) continue;
      const [sx, sy] = iso(f.x + slot + 0.5, f.y + 0.9, 0.2);
      glow(ctx, sx, sy, 38, `rgba(80,180,255,${0.35 * k})`);
    }
    if (f.type === 'standdesk' && env.screenOn(f, 0)) { const [sx, sy] = iso(f.x + 0.5, f.y + 0.9, 0.3); glow(ctx, sx, sy, 34, `rgba(80,180,255,${0.3 * k})`); }
    if (f.type === 'tv' || f.type === 'arcade' || f.type === 'bigscreen' || f.type === 'vending' || f.type === 'fishtank') glow(ctx, cx, cy, 60, `rgba(140,170,255,${0.22 * k})`);
  }
  // ceiling lights over each room keep the floor readable
  ctx.restore();
}

export function init() {
  app.hooks.bg.push(sky);
  app.hooks.world.push(world);
}
