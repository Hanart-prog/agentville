// Edit mode: place, move, rotate and remove furniture. Layout saves automatically.
import { app, api, screenToGrid } from './main.js';
import { CATALOG, CATEGORIES, compile, drawFurniture, footprint } from './furniture.js';
import { W, H, ENTRY, crossesWall, defaultLayout, newId } from './world.js';
import { iso, poly } from './iso.js';
import { retargetAll } from './sim.js';
import { button } from './roster.js';
import { el, esc, toast } from './ui.js';

const ed = { on: false, selected: null, ghost: null, drag: null, hoverTile: null, cat: 'Work' };
app.editor = ed;

const tray = el(`<div id="tray" class="panel hidden">
  <div class="tray-head">
    <b>🛠 Edit office</b>
    <div class="tabs"></div>
    <div class="spacer"></div>
    <div class="sel-tools hidden">
      <span class="sel-name"></span>
      <button class="btn rot" title="Rotate (R)">⟳ Rotate</button>
      <button class="btn dup" title="Duplicate (D)">⧉ Duplicate</button>
      <button class="btn del" title="Delete (Del)">🗑 Delete</button>
    </div>
    <button class="btn reset" title="Put everything back">↺ Reset</button>
    <button class="btn primary done">Done</button>
  </div>
  <div class="palette"></div>
  <div class="tray-hint muted">Pick an item to place it · click furniture to select · drag to move · <kbd>R</kbd> rotate · <kbd>Del</kbd> remove · <kbd>Esc</kbd> cancel</div>
</div>`);
document.body.appendChild(tray);
const editBtn = button('🛠 <span>Edit office</span>', 'Rearrange the furniture (E)', () => toggle(), 40);

function toggle(force) {
  ed.on = force ?? !ed.on;
  app.editing = ed.on;
  tray.classList.toggle('hidden', !ed.on);
  editBtn.classList.toggle('on', ed.on);
  document.body.classList.toggle('editing', ed.on);
  if (!ed.on) { select(null); ed.ghost = null; }
  renderPalette();
}

function renderPalette() {
  tray.querySelector('.tabs').innerHTML = CATEGORIES.map((c) => `<button class="tab ${c === ed.cat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('');
  tray.querySelectorAll('.tab').forEach((b) => (b.onclick = () => { ed.cat = b.dataset.c; renderPalette(); }));
  const items = Object.entries(CATALOG).filter(([, d]) => d.cat === ed.cat);
  tray.querySelector('.palette').innerHTML = items.map(([type, d]) => `<button class="pal ${ed.ghost && ed.ghost.type === type ? 'on' : ''}" data-type="${type}" title="${esc(d.name)} (${d.w}×${d.h})"><span>${d.icon}</span>${esc(d.name)}</button>`).join('');
  tray.querySelectorAll('.pal').forEach((b) => (b.onclick = () => {
    select(null);
    ed.ghost = ed.ghost && ed.ghost.type === b.dataset.type ? null : { id: '__ghost', type: b.dataset.type, x: 0, y: 0, r: 0 };
    renderPalette();
  }));
}

function select(f) {
  ed.selected = f ? f.id : null;
  const tools = tray.querySelector('.sel-tools');
  tools.classList.toggle('hidden', !f);
  if (f) tools.querySelector('.sel-name').textContent = `${CATALOG[f.type].icon} ${CATALOG[f.type].name}`;
}

// ---------------------------------------------------------------- validity + persistence
function valid(f, ignoreId) {
  const { w, h } = footprint(f);
  if (f.x < 0 || f.y < 0 || f.x + w > W || f.y + h > H) return false;
  if (crossesWall(f.x, f.y, w, h)) return false;
  const flat = CATALOG[f.type].flat;
  if (!flat && ENTRY.x >= f.x && ENTRY.x < f.x + w && ENTRY.y >= f.y && ENTRY.y < f.y + h) return false;
  if (flat) return true;
  for (const o of app.office.items) {
    if (o.id === ignoreId || o.id === f.id || CATALOG[o.type].flat) continue;
    const b = footprint(o);
    if (f.x < o.x + b.w && f.x + w > o.x && f.y < o.y + b.h && f.y + h > o.y) return false;
  }
  return true;
}

let saveTimer = null;
function changed() {
  app.office.recompile();
  retargetAll();
  const layout = { version: 1, items: app.office.items };
  localStorage.setItem('layout', JSON.stringify(layout));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api('/api/layout', { layout }).then((r) => { if (r.error) toast('Layout saved in this browser only (' + r.error + ')', 'warn'); }).catch(() => {}), 500);
}

function place(f) {
  const item = { id: newId(app.office.items), type: f.type, x: f.x, y: f.y, r: f.r };
  app.office.items.push(item);
  changed();
  return item;
}
function rotate(f) {
  const before = { ...f };
  f.r = ((f.r || 0) + 1) % 4;
  if (f.id !== '__ghost' && !valid(f, f.id)) {
    // try shifting into a free spot nearby before giving up
    const { w, h } = footprint(f);
    const ok = [[0, 0], [-1, 0], [0, -1], [-1, -1], [1, 0], [0, 1]].some(([dx, dy]) => { f.x = before.x + dx; f.y = before.y + dy; return valid(f, f.id); });
    if (!ok) { Object.assign(f, before); toast("No room to rotate it here", 'warn'); return; }
    void w; void h;
  }
  if (f.id !== '__ghost') changed();
}
function remove(f) {
  app.office.items = app.office.items.filter((o) => o !== f);
  app.office.layout.items = app.office.items;
  select(null);
  changed();
}
function duplicate(f) {
  const { w, h } = footprint(f);
  for (const [dx, dy] of [[w, 0], [0, h], [-w, 0], [0, -h], [w, h]]) {
    const c = { ...f, id: '__tmp', x: f.x + dx, y: f.y + dy };
    if (valid(c)) { select(place(c)); return; }
  }
  toast('No free space next to it', 'warn');
}

// ---------------------------------------------------------------- pointer
function tileAt(e, f) {
  const d = f ? CATALOG[f.type] : null;
  const [gx, gy] = screenToGrid(e.clientX, e.clientY, d && !d.flat ? 0.3 : 0);
  return { x: Math.floor(gx), y: Math.floor(gy) };
}
function centerOn(f, t) { const { w, h } = footprint(f); f.x = t.x - Math.floor((w - 1) / 2); f.y = t.y - Math.floor((h - 1) / 2); }

const pointer = {
  down(e) {
    if (!ed.on || ed.ghost) return false;
    const [gx, gy] = screenToGrid(e.clientX, e.clientY, 0.3);
    const f = app.office.itemAt(Math.floor(gx), Math.floor(gy)) || app.office.itemAt(...screenToGrid(e.clientX, e.clientY).map(Math.floor));
    if (!f) return false;
    select(f);
    const t = tileAt(e);
    ed.drag = { f, ox: t.x - f.x, oy: t.y - f.y, start: { x: f.x, y: f.y } };
    return true;
  },
  move(e) {
    if (!ed.drag) return;
    const { f, ox, oy } = ed.drag;
    const t = tileAt(e);
    f.x = t.x - ox; f.y = t.y - oy;
    ed.drag.ok = valid(f, f.id);
    app.office.compiled.set(f.id, compile(f));
  },
  up() {
    const d = ed.drag; ed.drag = null;
    if (!d) return;
    if (d.f.x === d.start.x && d.f.y === d.start.y) return;
    if (!valid(d.f, d.f.id)) { Object.assign(d.f, d.start); app.office.compiled.set(d.f.id, compile(d.f)); toast("Can't put it there", 'warn'); return; }
    changed();
  },
  click(e) {
    if (!ed.on) return false;
    if (ed.ghost) {
      if (valid(ed.ghost)) {
        const item = place(ed.ghost);
        if (!e.shiftKey) { ed.ghost = null; renderPalette(); select(item); }
      } else toast("Can't place it there", 'warn');
      return true;
    }
    select(null);
    return true;
  },
};

function hover(e) {
  if (!ed.on || !ed.ghost) return;
  centerOn(ed.ghost, tileAt(e, ed.ghost));
}

// ---------------------------------------------------------------- drawing
function footprintPoly(ctx, f, fill, stroke) {
  const { w, h } = footprint(f);
  poly(ctx, [iso(f.x, f.y), iso(f.x + w, f.y), iso(f.x + w, f.y + h), iso(f.x, f.y + h)], fill, stroke, 2);
}
function frame(dt, env) {
  env.selected = ed.selected;
  if (!ed.on) return;
  env.overlays.unshift((ctx) => {
    // light grid
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x++) { const [a, b] = iso(x, 0), [c, d] = iso(x, H); ctx.moveTo(a, b); ctx.lineTo(c, d); }
    for (let y = 0; y <= H; y++) { const [a, b] = iso(0, y), [c, d] = iso(W, y); ctx.moveTo(a, b); ctx.lineTo(c, d); }
    ctx.stroke();
    const sel = ed.selected && app.office.find(ed.selected);
    if (sel) {
      const ok = !ed.drag || ed.drag.ok !== false;
      footprintPoly(ctx, sel, ok ? 'rgba(255,210,63,0.18)' : 'rgba(255,77,94,0.3)', ok ? '#ffd23f' : '#ff4d5e');
    }
    if (ed.ghost) {
      const ok = valid(ed.ghost);
      footprintPoly(ctx, ed.ghost, ok ? 'rgba(61,220,132,0.2)' : 'rgba(255,77,94,0.3)', ok ? '#3ddc84' : '#ff4d5e');
      ctx.globalAlpha = 0.7;
      drawFurniture(ctx, ed.ghost, compile(ed.ghost), app.office.theme, { ...env, screenOn: () => false });
      ctx.globalAlpha = 1;
    }
  });
}

export function init() {
  app.hooks.click.unshift(pointer);
  app.hooks.hover.push(hover);
  app.hooks.frame.push(frame);
  tray.querySelector('.done').onclick = () => toggle(false);
  tray.querySelector('.rot').onclick = () => { const f = app.office.find(ed.selected); if (f) rotate(f); };
  tray.querySelector('.dup').onclick = () => { const f = app.office.find(ed.selected); if (f) duplicate(f); };
  tray.querySelector('.del').onclick = () => { const f = app.office.find(ed.selected); if (f) remove(f); };
  tray.querySelector('.reset').onclick = () => {
    if (!confirm('Reset the office to the default layout? Your arrangement will be replaced.')) return;
    app.office.setLayout(defaultLayout()); select(null); changed(); toast('Office reset');
  };
  app.hooks.key.push((e) => {
    if (e.key === 'e' || e.key === 'E') { toggle(); return; }
    if (!ed.on) return;
    const f = ed.ghost || app.office.find(ed.selected);
    if ((e.key === 'r' || e.key === 'R') && f) rotate(f);
    if ((e.key === 'd' || e.key === 'D') && f && !ed.ghost) duplicate(f);
    if ((e.key === 'Delete' || e.key === 'Backspace') && f && !ed.ghost) { e.preventDefault(); remove(f); }
    if (e.key === 'Escape') { if (ed.ghost) { ed.ghost = null; renderPalette(); } else select(null); }
  });
  // a layout saved in this browser wins if the server has none
  if (!(app.config && app.config.layout)) {
    try { const l = JSON.parse(localStorage.getItem('layout')); if (l && l.items) { app.office.setLayout(l); retargetAll(); } } catch { }
  }
  renderPalette();
}
