// Entry point: canvas, camera, input and the render loop.
import { iso, unIso } from './iso.js';
import { W, H, defaultLayout } from './world.js';
import { Office } from './office.js';
import { Weather } from './themes.js';

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

export const app = {
  config: null,
  office: null,
  weather: new Weather(),
  cam: { x: 0, y: 0, zoom: 1 },
  t: 0,
  w: 0, h: 0, dpr: 1,
  hooks: { frame: [], click: [], key: [], hover: [], post: [], bg: [], world: [] },
};

// ---------------------------------------------------------------- camera
export function fitCamera() {
  const [cx, cy] = iso(W / 2, H / 2);
  app.cam.x = cx; app.cam.y = cy - 20;
  const spanX = (W + H) * 32 + 120, spanY = (W + H) * 16 + 260;
  app.cam.zoom = Math.max(0.35, Math.min(2.2, Math.min(app.w / spanX, (app.h - 60) / spanY)));
}
export function screenToWorld(px, py) {
  return [(px - app.w / 2) / app.cam.zoom + app.cam.x, (py - app.h / 2) / app.cam.zoom + app.cam.y];
}
export function worldToScreen(wx, wy) {
  return [(wx - app.cam.x) * app.cam.zoom + app.w / 2, (wy - app.cam.y) * app.cam.zoom + app.h / 2];
}
export function screenToGrid(px, py, z = 0) {
  const [wx, wy] = screenToWorld(px, py);
  return unIso(wx, wy, z);
}

function resize() {
  app.dpr = Math.min(2, window.devicePixelRatio || 1);
  app.w = window.innerWidth; app.h = window.innerHeight;
  canvas.width = app.w * app.dpr; canvas.height = app.h * app.dpr;
  if (app.view3d) app.view3d.resize();
  app.weather.set(app.office ? app.office.theme.particles : null, app.w, app.h);
}

// ---------------------------------------------------------------- input
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, cx: app.cam.x, cy: app.cam.y, moved: false, owner: null };
  for (const fn of app.hooks.click) if (fn.down && fn.down(e)) { drag.owner = fn; break; }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) { for (const fn of app.hooks.hover) fn(e); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.owner && drag.owner.move) { drag.owner.move(e); return; }
  if (drag.moved) {
    canvas.classList.add('dragging');
    app.cam.x = drag.cx - dx / app.cam.zoom; app.cam.y = drag.cy - dy / app.cam.zoom;
  }
});
canvas.addEventListener('pointerup', (e) => {
  canvas.classList.remove('dragging');
  const d = drag; drag = null;
  if (!d) return;
  if (d.owner && d.owner.up) { d.owner.up(e, d.moved); return; }
  if (!d.moved) for (const fn of app.hooks.click) if (fn.click && fn.click(e)) break;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [bx, by] = screenToWorld(e.clientX, e.clientY);
  const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
  app.cam.zoom = Math.max(0.3, Math.min(3, app.cam.zoom * k));
  const [ax, ay] = screenToWorld(e.clientX, e.clientY);
  app.cam.x += bx - ax; app.cam.y += by - ay;
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  if ((e.key === 'c' || e.key === 'C') && !(app.view3d && app.view3d.active)) fitCamera();
  if (e.key === '?') document.getElementById('help').classList.toggle('hidden');
  if (e.key === 'Escape') document.getElementById('help').classList.add('hidden');
  for (const fn of app.hooks.key) fn(e);
});
window.addEventListener('resize', resize);
document.querySelector('#help .close').onclick = () => document.getElementById('help').classList.add('hidden');
document.getElementById('help').onclick = (e) => { if (e.target.id === 'help') e.target.classList.add('hidden'); };

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  app.t += dt;
  const { office } = app;
  ctx.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
  office.drawBackground(ctx, app.w, app.h, app.t);
  for (const fn of app.hooks.bg) fn(ctx, app.w, app.h);

  const env = { t: app.t, extra: [], overlays: [], screenOn: () => false, busyItems: new Set() };
  for (const fn of app.hooks.frame) fn(dt, env);

  // in 3D mode this canvas only paints the sky; WebGL draws the office on top
  const v3 = app.view3d && app.view3d.active ? app.view3d : null;
  if (v3) v3.render(env, dt);
  else {
    ctx.setTransform(app.dpr * app.cam.zoom, 0, 0, app.dpr * app.cam.zoom,
      app.dpr * (app.w / 2 - app.cam.x * app.cam.zoom), app.dpr * (app.h / 2 - app.cam.y * app.cam.zoom));
    office.draw(ctx, env, env.extra);
    for (const fn of app.hooks.world) fn(ctx, env);
    for (const fn of env.overlays) fn(ctx);
  }

  const pctx = v3 ? v3.post : ctx;
  pctx.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
  if (v3) pctx.clearRect(0, 0, app.w, app.h);
  app.weather.step(pctx, app.w, app.h, dt);
  for (const fn of app.hooks.post) fn(pctx, dt);
  requestAnimationFrame(frame);
}

export async function api(path, body) {
  // the login cookie rides along; the custom header blocks cross-site requests
  const opts = body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Agentville': '1' }, body: JSON.stringify(body) };
  const r = await fetch(path, opts);
  if (r.status === 401) { location.reload(); return {}; }
  return r.json();
}

const MODULES = ['./sim.js', './ui.js', './roster.js', './customize.js', './themepicker.js', './editor.js', './npcs.js', './hire.js', './celebrate.js', './daynight.js', './sound.js', './view3d.js'];

async function boot() {
  try { app.config = await api('/api/config'); } catch { app.config = {}; }
  const layout = app.config.layout && app.config.layout.items ? app.config.layout : defaultLayout();
  app.office = new Office(layout, app.config.theme || 'hq');
  resize();
  fitCamera();
  // feature modules register themselves on app.hooks
  for (const path of MODULES) {
    try { const m = await import(path); if (m.init) m.init(); } catch (e) { console.error('module failed', path, e); }
  }
  requestAnimationFrame(frame);
}
boot();
