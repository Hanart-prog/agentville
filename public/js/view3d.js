// Real 3D view: the same office, furniture and agents in WebGL, orbit-able.
// three.js (vendored in /vendor/three) is loaded the first time you switch to 3D (press 3).
import { app } from './main.js';
import { sim, STATUS } from './sim.js';
import { button } from './roster.js';
import { toast, esc } from './ui.js';
import { W, H, ROOMS } from './world.js';
import { CATALOG } from './furniture.js';
import { lookFor } from './people.js';
import { light as daylight } from './daynight.js';

const ZS = 0.75;                // grid z units → world height
let THREE = null, OrbitControls = null;
let renderer, scene, camera, controls, glCanvas, postCanvas, labels;
let staticGroup, sun, hemi, lampLights = [];
let builtFor = null;            // { compiled, themeId }
const figures = new Map();      // actor id → { group, parts, label }
const screens = [];             // { mesh, f, slot }
const matCache = new Map();
let unitBox;

export const view3d = {
  active: false,
  post: null,
  resize,
  render,
  project,
};

// -------------------------------------------------------------- helpers
function parseColor(c) {
  if (typeof c !== 'string') return { hex: '#888888', a: 1 };
  const m = c.match(/^rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b, a = 1] = m[1].split(',').map(Number);
    return { hex: `rgb(${r},${g},${b})`, a };
  }
  return { hex: c, a: 1 };
}
function resolve(c, theme) {
  if (typeof c !== 'string' || c[0] !== '$') return c;
  return theme[c.slice(1)] || '#888';
}
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const { hex, a } = parseColor(color);
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setStyle(hex), roughness: o.roughness ?? 0.75, metalness: o.metalness ?? 0.05,
    transparent: a < 1 || o.opacity !== undefined, opacity: o.opacity ?? a, depthWrite: !(a < 1) });
  if (o.emissive) m.emissive.setStyle(o.emissive);
  matCache.set(key, m);
  return m;
}
// a box in grid coordinates: (x, y) on the floor, z up, sizes w × h × d
function gbox(x, y, z, w, h, d, material, shadows = true) {
  const m = new THREE.Mesh(unitBox, material);
  m.scale.set(Math.max(w, 0.001), Math.max(d * ZS, 0.001), Math.max(h, 0.001));
  m.position.set(x + w / 2, (z + d / 2) * ZS, y + h / 2);
  m.castShadow = shadows && !material.transparent; m.receiveShadow = true;
  return m;
}

// -------------------------------------------------------------- setup
async function load() {
  if (THREE) return true;
  try {
    THREE = await import('three');
    ({ OrbitControls } = await import('three/addons/controls/OrbitControls.js'));
  } catch (e) {
    console.error(e);
    THREE = null;
    toast('Could not load the 3D engine (see the browser console)', 'warn', 6000);
    return false;
  }
  unitBox = new THREE.BoxGeometry(1, 1, 1);
  glCanvas = document.createElement('canvas'); glCanvas.id = 'scene3d';
  postCanvas = document.createElement('canvas'); postCanvas.id = 'post3d';
  labels = document.createElement('div'); labels.id = 'labels3d';
  const scene2d = document.getElementById('scene');
  scene2d.after(glCanvas, postCanvas, labels);
  view3d.post = postCanvas.getContext('2d');

  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  controls = new OrbitControls(camera, glCanvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 6; controls.maxDistance = 110;
  controls.screenSpacePanning = false;
  resetCamera();

  hemi = new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.6);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff3e0, 2.2);
  sun.position.set(W / 2 + 18, 34, H / 2 + 26);
  sun.target.position.set(W / 2, 0, H / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  // click to select (a click is a press without much movement)
  let down = null;
  glCanvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  glCanvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const hit = pick(e.clientX, e.clientY);
    sim.select(hit && hit.kind === 'agent' ? hit.id : null);
  });
  glCanvas.addEventListener('pointermove', (e) => {
    if (e.buttons) return;
    const hit = pick(e.clientX, e.clientY);
    glCanvas.style.cursor = hit && hit.kind === 'agent' ? 'pointer' : 'grab';
  });
  resize();
  return true;
}

function resetCamera() {
  controls.target.set(W / 2, 0, H / 2);
  camera.position.set(W / 2 + 21, 23, H / 2 + 23);
  controls.update();
}

function resize() {
  if (!renderer) return;
  renderer.setPixelRatio(app.dpr);
  renderer.setSize(app.w, app.h, false);
  postCanvas.width = app.w * app.dpr; postCanvas.height = app.h * app.dpr;
  camera.aspect = app.w / app.h; camera.updateProjectionMatrix();
}

function pick(px, py) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(px / app.w * 2 - 1, -(py / app.h) * 2 + 1), camera);
  const objs = [...figures.values()].map((f) => f.group);
  const hits = ray.intersectObjects(objs, true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.actorId) o = o.parent;
    if (o) return sim.actors.get(o.userData.actorId);
  }
  return null;
}

export function project(gx, gy, gz = 0) {
  const v = new THREE.Vector3(gx, gz * ZS, gy).project(camera);
  return [(v.x + 1) / 2 * app.w, (1 - v.y) / 2 * app.h, v.z];
}

// -------------------------------------------------------------- the building
function floorTexture(a, b, w, h) {
  const c = document.createElement('canvas');
  const px = 16;
  c.width = w * px; c.height = h * px;
  const g = c.getContext('2d');
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * px, y * px, px, px); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}
function labelTexture(text, color) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = color; g.font = 'bold 64px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; g.textBaseline = 'middle';
  g.fillText(text, 8, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function build() {
  const office = app.office, th = office.theme;
  if (staticGroup) { scene.remove(staticGroup); staticGroup.traverse((o) => { if (o.geometry && o.geometry !== unitBox) o.geometry.dispose(); }); }
  for (const l of lampLights) scene.remove(l);
  lampLights = [];
  matCache.clear();
  screens.length = 0;
  staticGroup = new THREE.Group();
  const add = (m) => (staticGroup.add(m), m);

  // slab and floors
  add(gbox(-0.15, -0.15, -0.7, W + 0.15, H + 0.15, 0.7, mat(th.slab)));
  for (const r of ROOMS) {
    const [a, b] = th.floor[r.id];
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h), new THREE.MeshStandardMaterial({ map: floorTexture(a, b, r.w, r.h), roughness: 0.9 }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(r.x + r.w / 2, 0.002, r.y + r.h / 2);
    plane.receiveShadow = true;
    add(plane);
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.75), new THREE.MeshBasicMaterial({ map: labelTexture(`${r.icon}  ${r.name.toUpperCase()}`, th.labels), transparent: true, depthWrite: false }));
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(r.x + 0.55 + 4, 0.01, r.y + 0.6 + 0.375);
    add(lbl);
  }

  // outer back walls: a low base, tall glass, a frame on top, mullions every 2 tiles
  const T = 0.14, HGT = 2.6;
  add(gbox(-T, -T, 0, W + T, T, 0.28, mat(th.wall)));
  add(gbox(-T, -T, 0, T, H + T, 0.28, mat(th.wall)));
  add(gbox(-T, -T, 0.28, W + T, 0.04, HGT - 0.28, mat(th.glass), false));
  add(gbox(-T, -T, 0.28, 0.04, H + T, HGT - 0.28, mat(th.glass), false));
  add(gbox(-T, -T, HGT, W + T, T, 0.12, mat(th.frame)));
  add(gbox(-T, -T, HGT, T, H + T, 0.12, mat(th.frame)));
  for (let x = 0; x <= W; x += 2) add(gbox(x - 0.04, -T, 0.28, 0.08, T, HGT - 0.28, mat(th.frame)));
  for (let y = 0; y <= H; y += 2) add(gbox(-T, y - 0.04, 0.28, T, 0.08, HGT - 0.28, mat(th.frame)));

  // partitions
  for (const p of office.walls) {
    const v = p.x0 === p.x1;
    const x0 = v ? p.x0 - 0.05 : p.x0, y0 = v ? p.y0 : p.y0 - 0.05, w = v ? 0.1 : 1, h = v ? 1 : 0.1;
    add(gbox(x0, y0, 0, w, h, 0.18, mat(th.wall)));
    add(gbox(x0 + (v ? 0.02 : 0), y0 + (v ? 0 : 0.02), 0.18, v ? 0.06 : w, v ? h : 0.06, 0.95, mat(th.partition), false));
    add(gbox(x0, y0, 1.13, w, h, 0.05, mat(th.frame)));
  }

  // furniture, straight from the compiled 2D parts
  for (const f of office.items) {
    const cf = office.compiled.get(f.id);
    for (const p of cf.parts) {
      const color = resolve(p.c, th);
      const opts = p.o.screen ? { roughness: 0.3, emissive: '#000000' } : p.c === '$metal' ? { metalness: 0.5, roughness: 0.4 } : {};
      const m = add(gbox(p.x, p.y, p.z, p.w, p.h, p.d, p.o.screen ? mat(color, opts).clone() : mat(color, opts), !CATALOG[f.type].flat));
      if (p.o.screen) screens.push({ mesh: m, f, slot: p.o.slot });
    }
    if (f.type === 'lamp') {
      const l = new THREE.PointLight(0xffc98a, 0, 7, 1.6);
      const d = CATALOG.lamp;
      l.position.set(f.x + d.w / 2, 1.6 * ZS, f.y + d.h / 2);
      scene.add(l); lampLights.push(l);
    }
  }
  // chairs at the seats
  for (const s of office.nav.spots) {
    if (!s.chair) continue;
    if (s.chair === 'stool') {
      add(gbox(s.x + 0.45, s.y + 0.45, 0, 0.1, 0.1, 0.5, mat('#555555')));
      add(gbox(s.x + 0.28, s.y + 0.28, 0.5, 0.44, 0.44, 0.06, mat(th.fabric2 || '#cc3333')));
    } else {
      add(gbox(s.x + 0.45, s.y + 0.45, 0, 0.1, 0.1, 0.3, mat('#3a3f4a')));
      add(gbox(s.x + 0.2, s.y + 0.2, 0.3, 0.6, 0.6, 0.08, mat(th.fabric || '#334455')));
      const back = { N: [0.2, 0.78, 0.6, 0.08], S: [0.2, 0.14, 0.6, 0.08], E: [0.14, 0.2, 0.08, 0.6], W: [0.78, 0.2, 0.08, 0.6] }[s.face] || [0.2, 0.78, 0.6, 0.08];
      add(gbox(s.x + back[0], s.y + back[1], 0.38, back[2], back[3], 0.5, mat(th.fabric || '#334455')));
    }
  }
  scene.add(staticGroup);
  builtFor = { compiled: office.compiled, themeId: office.themeId };
}

// -------------------------------------------------------------- characters
const FACING = { N: Math.PI, S: 0, E: Math.PI / 2, W: -Math.PI / 2 };
function figure(a) {
  const g = new THREE.Group();
  g.userData.actorId = a.id;
  const parts = {};
  const P = (name, geo, color, x, y, z) => {
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z); m.castShadow = true;
    g.add(m); parts[name] = m; return m;
  };
  const r = a.render;
  if (r === 'cat') {
    P('body', new THREE.BoxGeometry(0.22, 0.2, 0.5), '#3a3a3a', 0, 0.2, 0);
    P('head', new THREE.SphereGeometry(0.14, 12, 10), '#3a3a3a', 0, 0.36, 0.26);
    P('tail', new THREE.BoxGeometry(0.05, 0.35, 0.05), '#3a3a3a', 0, 0.42, -0.26);
  } else if (r === 'duck') {
    P('body', new THREE.SphereGeometry(0.34, 16, 12), '#ffd23f', 0, 0.34, 0);
    P('head', new THREE.SphereGeometry(0.22, 16, 12), '#ffd23f', 0, 0.78, 0.12);
    P('beak', new THREE.BoxGeometry(0.16, 0.06, 0.18), '#ff8a3d', 0, 0.76, 0.36);
  } else if (r === 'roomba') {
    P('body', new THREE.CylinderGeometry(0.32, 0.32, 0.1, 24), '#2b2f36', 0, 0.06, 0);
    P('led', new THREE.SphereGeometry(0.04, 8, 6), '#3ddc84', 0, 0.12, 0.2);
  } else if (r === 'yeti') {
    P('body', new THREE.CapsuleGeometry(0.42, 0.7, 6, 14), '#f4f7fb', 0, 0.85, 0);
    P('face', new THREE.BoxGeometry(0.4, 0.3, 0.1), '#8fb8d6', 0, 1.25, 0.36);
  } else {
    const look = a.look || lookFor(a.id);
    const legGeo = new THREE.BoxGeometry(0.13, 0.42, 0.14);
    P('legL', legGeo, look.pants, -0.08, 0.21, 0);
    P('legR', legGeo, look.pants, 0.08, 0.21, 0);
    P('torso', new THREE.BoxGeometry(0.36, 0.4, 0.22), look.shirt, 0, 0.62, 0);
    P('armL', new THREE.BoxGeometry(0.09, 0.36, 0.1), look.shirt, -0.23, 0.62, 0);
    P('armR', new THREE.BoxGeometry(0.09, 0.36, 0.1), look.shirt, 0.23, 0.62, 0);
    P('head', new THREE.SphereGeometry(0.17, 18, 14), look.skin, 0, 0.98, 0);
    if (look.style !== 'bald') P('hair', new THREE.SphereGeometry(0.18, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), look.hair, 0, 1.0, -0.01);
    P('eyeL', new THREE.SphereGeometry(0.022, 6, 6), '#1a1a1a', -0.06, 1.0, 0.155);
    P('eyeR', new THREE.SphereGeometry(0.022, 6, 6), '#1a1a1a', 0.06, 1.0, 0.155);
    for (const k of ['legL', 'legR', 'armL', 'armR']) {
      // pivot limbs at the hip / shoulder
      const m = parts[k]; const pivot = new THREE.Group();
      const top = k.startsWith('leg') ? 0.42 : 0.8;
      pivot.position.set(m.position.x, top, 0); m.position.set(0, m.position.y - top, 0);
      g.remove(m); pivot.add(m); g.add(pivot); parts[k] = pivot;
    }
  }
  // status ring on the floor
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.015; ring.visible = a.kind === 'agent';
  g.add(ring); parts.ring = ring;
  g.scale.setScalar(ZS * 1.3);
  scene.add(g);

  const label = document.createElement('div');
  label.className = 'tag3d';
  if (a.kind === 'agent') label.onclick = () => sim.select(a.id);
  labels.appendChild(label);
  return { group: g, parts, label, sig: '' };
}

function updateFigures(dt) {
  const seen = new Set();
  for (const a of sim.actors.values()) {
    seen.add(a.id);
    let fig = figures.get(a.id);
    const lookSig = JSON.stringify(a.look || '') + a.render;
    if (fig && fig.lookSig !== lookSig) { scene.remove(fig.group); fig.label.remove(); fig = null; }
    if (!fig) { fig = figure(a); fig.lookSig = lookSig; figures.set(a.id, fig); }
    const { group: g, parts } = fig;
    const sitting = a.pose === 'sit' || a.pose === 'nap';
    g.visible = a.alpha > 0.05;
    g.position.set(a.x, sitting ? 0.36 * ZS : 0, a.y);
    const want = FACING[a.facing] ?? 0;
    let d = want - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    g.rotation.y += d * Math.min(1, dt * 12);
    if (parts.legL) {
      const sw = a.pose === 'walk' ? Math.sin(a.phase) * 0.6 : 0;
      parts.legL.rotation.x = sitting ? -Math.PI / 2 : sw; parts.legR.rotation.x = sitting ? -Math.PI / 2 : -sw;
      const typing = a.kind === 'agent' && a.data.status === 'working' && a.spot && a.spot.act === 'work' && a.arrived;
      const tap = typing ? Math.sin(app.t * 18 + a.blinkSeed) * 0.15 : 0;
      parts.armL.rotation.x = typing ? -1.1 + tap : -sw * 0.8; parts.armR.rotation.x = typing ? -1.1 - tap : sw * 0.8;
      g.position.y += a.pose === 'walk' ? Math.abs(Math.sin(a.phase)) * 0.04 : 0;
      if (a.pose === 'nap') g.rotation.z = 0; // keep it simple: nappers sit
    }
    if (a.render === 'roomba') g.rotation.y += dt * 0.5;
    if (parts.tail) parts.tail.rotation.x = Math.sin(app.t * 3) * 0.4;
    if (a.kind === 'agent') {
      const st = STATUS[a.data.status] || STATUS.idle;
      parts.ring.material.color.setStyle(sim.selected === a.id ? '#ffd23f' : st.color);
      parts.ring.material.opacity = a.data.status === 'blocked' ? 0.5 + 0.5 * Math.sin(app.t * 6) : 0.9;
    }
    placeLabel(a, fig);
  }
  for (const [id, fig] of figures) if (!seen.has(id)) { scene.remove(fig.group); fig.label.remove(); figures.delete(id); }
}

function placeLabel(a, fig) {
  const el = fig.label;
  if (a.alpha < 0.05 || a.hideTag) { el.style.display = 'none'; return; }
  const top = a.render === 'cat' || a.render === 'roomba' ? 0.7 : a.render === 'yeti' ? 2 : a.pose === 'sit' ? 1.75 : 1.6;
  const [sx, sy, z] = project(a.x, a.y, top);
  if (z > 1 || sx < -100 || sx > app.w + 100 || sy < -60 || sy > app.h + 60) { el.style.display = 'none'; return; }
  el.style.display = '';
  const isAgent = a.kind === 'agent';
  const name = isAgent ? a.data.name : a.name;
  const st = isAgent ? (STATUS[a.data.status] || STATUS.idle) : null;
  const now = performance.now();
  const bubble = a.bubble && now < a.bubble.until ? a.bubble.text : '';
  const sig = `${name}|${st ? st.color : ''}|${bubble}|${sim.selected === a.id}`;
  if (fig.sig !== sig) {
    fig.sig = sig;
    el.className = 'tag3d' + (isAgent ? ' agent' : ' npc') + (sim.selected === a.id ? ' sel' : '');
    el.innerHTML = (bubble ? `<div class="bub3d">${esc(bubble)}</div>` : '') +
      `<span class="nm">${st ? `<i style="background:${st.color}"></i>` : ''}${esc(name)}</span>`;
  }
  el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
  el.style.zIndex = String(Math.round((1 - z) * 100000));
}

// -------------------------------------------------------------- per frame
let focusTo = null;
function render(env, dt) {
  const office = app.office;
  if (!builtFor || builtFor.compiled !== office.compiled || builtFor.themeId !== office.themeId) build();
  // screens light up when someone's working at them
  for (const s of screens) {
    const on = env.screenOn(s.f, s.slot);
    s.mesh.material.color.setStyle(on ? (office.theme.night ? '#3cc8ff' : '#5ab8f0') : '#0f1218');
    s.mesh.material.emissive.setStyle(on ? '#1f6fa8' : '#000000');
  }
  // light follows the theme and the clock
  const night = office.theme.night;
  const { dark, golden } = night || localStorage.getItem('daynight') === '0' ? { dark: night ? 0.75 : 0, golden: 0 } : daylight();
  hemi.intensity = 1.6 - dark * 0.9;
  sun.intensity = 2.2 * (1 - dark * 0.85);
  sun.color.setRGB(1, 0.95 - golden * 0.25, 0.88 - golden * 0.4);
  for (const l of lampLights) l.intensity = dark * 6;

  if (focusTo) {
    controls.target.lerp(focusTo, Math.min(1, dt * 5));
    if (controls.target.distanceTo(focusTo) < 0.05) focusTo = null;
  }
  updateFigures(dt);
  controls.update();
  renderer.render(scene, camera);
}

// -------------------------------------------------------------- switching
let btn;
async function setActive(on) {
  if (on && app.editing) { toast('Finish editing first: the editor works in 2D'); return; }
  if (on && !(await load())) return;
  view3d.active = on;
  localStorage.setItem('view', on ? '3d' : '2d');
  document.body.classList.toggle('view3d', on);
  btn.innerHTML = on ? '🧊 <span>3D</span>' : '🗺 <span>2D</span>';
  btn.classList.toggle('on', on);
  const hint = document.getElementById('hint');
  if (hint) hint.innerHTML = on ? 'click an agent · drag to orbit · right-drag to pan · scroll to zoom · <kbd>3</kbd> back to 2D'
    : 'click an agent · drag to pan · scroll to zoom · <kbd>?</kbd> shortcuts';
  if (on) { glCanvas.style.display = ''; postCanvas.style.display = ''; labels.style.display = ''; }
  else if (glCanvas) { glCanvas.style.display = 'none'; postCanvas.style.display = 'none'; labels.style.display = 'none'; }
}

export function init() {
  app.view3d = view3d;
  btn = button('🗺 <span>2D</span>', 'Switch between the isometric map and orbit-able 3D (3)', () => setActive(!view3d.active), 38);
  app.hooks.key.push((e) => {
    if (e.key === '3' && !e.metaKey && !e.ctrlKey) setActive(!view3d.active);
    if ((e.key === 'c' || e.key === 'C') && view3d.active) resetCamera();
    // the editor is 2D only: drop back when it opens
    if ((e.key === 'e' || e.key === 'E') && view3d.active) setTimeout(() => app.editing && setActive(false), 0);
  });
  app.hooks.frame.push(() => { if (view3d.active && app.editing) setActive(false); });
  sim.on('select', (a) => {
    if (!view3d.active || !a) return;
    const actor = sim.actors.get(a.id);
    if (actor) focusTo = new THREE.Vector3(actor.x, 0, actor.y);
  });
  if (localStorage.getItem('view') === '3d' || new URLSearchParams(location.search).get('view') === '3d') setActive(true);
}
