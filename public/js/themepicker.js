// Theme picker: pick the world your office floats in.
import { app, api } from './main.js';
import { THEMES, THEME_ORDER } from './themes.js';
import { button } from './roster.js';
import { el, esc, toast } from './ui.js';

const modal = el(`<div id="themes" class="modal hidden"><div class="modal-card">
  <div class="modal-head"><b>🎨 Pick your office</b><span class="muted">Where should the team work today?</span><button class="icon-btn close">✕</button></div>
  <div class="theme-grid"></div></div></div>`);
document.body.appendChild(modal);
const grid = modal.querySelector('.theme-grid');
let previews = [], raf = null;

function open(show) {
  modal.classList.toggle('hidden', !show);
  btn.classList.toggle('on', show);
  if (show) { render(); loop(); } else cancelAnimationFrame(raf);
}

function render() {
  grid.innerHTML = THEME_ORDER.map((id) => {
    const t = THEMES[id];
    return `<button class="theme-card ${app.office.themeId === id ? 'on' : ''}" data-id="${id}">
      <canvas></canvas>
      <div class="theme-meta"><b>${t.emoji} ${esc(t.name)}</b><span>${esc(t.blurb)}</span></div>
    </button>`;
  }).join('');
  previews = [...grid.querySelectorAll('.theme-card')].map((b) => ({ id: b.dataset.id, canvas: b.querySelector('canvas') }));
  grid.querySelectorAll('.theme-card').forEach((b) => (b.onclick = () => apply(b.dataset.id)));
}

function loop() {
  const t = performance.now() / 1000;
  for (const p of previews) {
    const c = p.canvas, d = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * d) { c.width = w * d; c.height = h * d; }
    const ctx = c.getContext('2d');
    ctx.setTransform(d * 0.5, 0, 0, d * 0.5, 0, 0);
    THEMES[p.id].bg(ctx, w * 2, h * 2, t);
  }
  raf = requestAnimationFrame(loop);
}

export function apply(id, quiet) {
  if (!Object.prototype.hasOwnProperty.call(THEMES, id)) return;
  const veil = document.getElementById('veil') || document.body.appendChild(el('<div id="veil"></div>'));
  veil.classList.add('on');
  setTimeout(() => {
    app.office.setTheme(id);
    app.weather.set(THEMES[id].particles, app.w, app.h);
    document.documentElement.dataset.theme = id;
    veil.classList.remove('on');
  }, quiet ? 0 : 260);
  localStorage.setItem('theme', id);
  if (!quiet) {
    api('/api/prefs', { theme: id }).catch(() => {});
    toast(`${THEMES[id].emoji} Welcome to ${THEMES[id].name}`);
    open(false);
  }
}

const btn = button('🎨 <span>Themes</span>', 'Change the world outside (T)', () => open(modal.classList.contains('hidden')), 30);

export function init() {
  modal.querySelector('.close').onclick = () => open(false);
  modal.onclick = (e) => { if (e.target === modal) open(false); };
  app.hooks.key.push((e) => {
    if ((e.key === 't' || e.key === 'T') && !e.shiftKey) open(modal.classList.contains('hidden'));
    if (e.key === 'Escape') open(false);
  });
  // keyboard shortcut to cycle: Shift+T
  app.hooks.key.push((e) => { if (e.key === 'T' && e.shiftKey) { const i = THEME_ORDER.indexOf(app.office.themeId); apply(THEME_ORDER[(i + 1) % THEME_ORDER.length]); } });
  const saved = (app.config && app.config.theme) || localStorage.getItem('theme');
  if (saved && saved !== app.office.themeId) apply(saved, true);
  document.documentElement.dataset.theme = app.office.themeId;
}
