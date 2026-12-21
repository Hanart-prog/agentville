// Simulation: turns agent states into characters that walk to the right room.
import { app, api, worldToScreen } from './main.js';
import { iso, roundRect, ellipse } from './iso.js';
import { drawPerson, drawCat, drawDuck, drawRoomba, drawYeti, lookFor } from './people.js';
import { ENTRY, roomAt } from './world.js';

const STATUS = {
  working: { color: '#3ddc84', label: 'Working', icon: '💻' },
  review: { color: '#5ab0ff', label: 'Ready for review', icon: '🔍' },
  blocked: { color: '#ff4d5e', label: 'Needs you', icon: '🙋' },
  idle: { color: '#f5b942', label: 'Chilling', icon: '☕' },
};
export { STATUS };
const FUN = new Set(['play', 'game', 'sit', 'nap', 'drink', 'coffee', 'snack', 'chat', 'music', 'read', 'watch']);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const SAYINGS = {
  working: ['Back to it! 💻', 'On it.', 'Time to ship 🚀', 'Heads down 🎧', 'Coffee kicked in. Coding.'],
  review: ["PR's up! Who wants to review? 🙏", 'Ready for review 📦', 'Off to the review room 🔍', 'Tests green ✅ PR open'],
  blocked: ['Hey boss, I need you 🙋', 'Blocked — need your OK', 'Waiting on you…', 'Quick question for the human!'],
  idle: ['Done! Coffee time ☕', 'Taking five.', 'Ping me when you need me', 'Who’s up for pool? 🎱'],
  hello: ['Morning, team! 👋', 'Reporting for duty!', 'New desk, who dis?', 'Hi everyone! Where’s the coffee?'],
  bye: ['Clocking out 👋', 'See ya!', 'My work here is done ✌️'],
  stillBlocked: ['Still waiting on you… 👀', '*taps desk impatiently*', 'Boss? Hellooo? 🙋'],
};

export class Actor {
  constructor(id, o = {}) {
    Object.assign(this, { id, x: ENTRY.x + 0.5, y: ENTRY.y + 0.5, path: [], spot: null, pose: 'stand', facing: 'N', phase: 0, alpha: 0, speed: 2.6, bubble: null, kind: 'agent', render: 'person' }, o);
    this.blinkSeed = Math.random() * 100;
  }
  get tile() { return { x: Math.floor(this.x), y: Math.floor(this.y) }; }
  goTo(tx, ty) {
    const t = this.tile;
    const p = app.office.nav.path(t.x, t.y, tx, ty);
    if (p === null) { this.path = []; this.x = tx + 0.5; this.y = ty + 0.5; return false; }
    this.path = p;
    this.arrived = !p.length;
    return true;
  }
  say(text, ms = 4500, tone = 'normal') { this.bubble = { text, until: performance.now() + ms, tone, born: performance.now() }; }
  step(dt) {
    if (this.path.length) {
      const n = this.path[0], tx = n.x + 0.5, ty = n.y + 0.5;
      const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
      const mv = this.speed * dt;
      if (Math.abs(dx) > Math.abs(dy)) this.facing = dx > 0 ? 'E' : 'W'; else if (d > 0.01) this.facing = dy > 0 ? 'S' : 'N';
      if (d <= mv) { this.x = tx; this.y = ty; this.path.shift(); } else { this.x += dx / d * mv; this.y += dy / d * mv; }
      this.pose = 'walk'; this.phase += dt * 12;
      this.arrived = false;
    } else {
      if (!this.arrived) { this.arrived = true; this.arrivedAt = performance.now(); if (this.onArrive) this.onArrive(); }
      this.pose = this.spot ? this.spot.pose || 'stand' : 'stand';
      if (this.spot && this.spot.face) this.facing = this.spot.face;
    }
    const target = this.leaving && !this.path.length ? 0 : 1;
    this.alpha += Math.sign(target - this.alpha) * Math.min(Math.abs(target - this.alpha), dt * 2.5);
  }
}

export const sim = {
  actors: new Map(), agents: [], reserved: new Map(), selected: null, mode: 'live', demo: false,
  listeners: {},
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
  emit(ev, data) { (this.listeners[ev] || []).forEach((fn) => fn(data)); },
  log(icon, text) { this.emit('event', { icon, text, at: Date.now() }); },
  agent(id) { return this.agents.find((a) => a.id === id); },
};

// ---------------------------------------------------------------- spots
function release(a) { if (a.spot) { if (sim.reserved.get(a.spot.key) === a.id) sim.reserved.delete(a.spot.key); a.spot = null; } }
function reserve(a, s) { release(a); a.spot = s; if (s) sim.reserved.set(s.key, a.id); }
const isFree = (s, a) => !sim.reserved.has(s.key) || sim.reserved.get(s.key) === a.id;
function dist(a, s) { return Math.abs(a.x - s.x) + Math.abs(a.y - s.y); }

function chooseSpot(a, mode) {
  const spots = app.office.nav.spots;
  if (mode === 'work') {
    if (a.desk) { const s = spots.find((q) => q.key === a.desk); if (s && isFree(s, a)) return s; }
    const desks = spots.filter((s) => s.act === 'work' && isFree(s, a));
    const main = desks.filter((s) => s.room === 'main');
    const pool = main.length ? main : desks;
    if (pool.length) { pool.sort((p, q) => p.y - q.y || p.x - q.x); const s = pool[0]; a.desk = s.key; return s; }
    const think = spots.filter((s) => s.act === 'think' && isFree(s, a));
    if (think.length) return pick(think);
    return null;
  }
  if (mode === 'review') {
    const rs = spots.filter((s) => s.room === 'review' && isFree(s, a));
    const table = rs.filter((s) => s.act === 'review');
    if (table.length) return pick(table);
    if (rs.length) return pick(rs);
    return null;
  }
  // party time after a merge: everyone heads for the bar
  if (a.party && performance.now() < a.party) {
    const bar = spots.filter((s) => (s.act === 'drink' || s.room === 'bar') && isFree(s, a));
    if (bar.length) return pick(bar);
  }
  // idle: join a friend at a game sometimes, otherwise any fun spot
  const fun = spots.filter((s) => FUN.has(s.act) && s.room !== 'review' && isFree(s, a) && (s.room !== 'main' || s.act === 'chat'));
  if (!fun.length) return null;
  if (Math.random() < 0.5) {
    const friendly = fun.filter((s) => s.act === 'play' && spots.some((o) => o.fid === s.fid && o.key !== s.key && sim.reserved.has(o.key) && sim.reserved.get(o.key) !== a.id));
    if (friendly.length) return pick(friendly);
  }
  return pick(fun);
}

function modeFor(status) { return status === 'working' || status === 'blocked' ? 'work' : status === 'review' ? 'review' : 'idle'; }

function retarget(a) {
  const mode = modeFor(a.data.status);
  a.mode = mode;
  const s = chooseSpot(a, mode);
  reserve(a, s);
  if (s) a.goTo(s.x, s.y);
  else { const t = app.office.nav.randomTileIn(mode === 'work' ? 'main' : mode === 'review' ? 'review' : pick(['lounge', 'rec', 'bar'])); a.goTo(t.x, t.y); }
  a.idleUntil = performance.now() + 25000 + Math.random() * 45000;
}
export function party(a, ms = 90000) {
  a.party = performance.now() + ms;
  if (a.mode === 'idle') { release(a); retarget(a); }
}
export function retargetAll() { for (const a of sim.actors.values()) if (a.kind === 'agent' && !a.leaving) { if (a.desk && !app.office.nav.spots.some((s) => s.key === a.desk)) a.desk = null; release(a); retarget(a); } }

// ---------------------------------------------------------------- sync with server
let firstSync = true;
function sync(state) {
  sim.mode = state.mode;
  // editor extensions with no session are hidden unless asked for
  const showDormant = localStorage.getItem('showDormant') === '1';
  sim.dormantCount = state.agents.filter((a) => a.dormant).length;
  state.agents = state.agents.filter((a) => showDormant || !a.dormant);
  sim.agents = state.agents;
  const seen = new Set();
  for (const ag of state.agents) {
    seen.add(ag.id);
    let a = sim.actors.get(ag.id);
    if (!a) {
      a = new Actor(ag.id, { data: ag });
      a.look = lookFor(ag.key || ag.name, ag.look);
      sim.actors.set(ag.id, a);
      retarget(a);
      if (firstSync) {
        // already here when the page opened: skip the walk from the door
        const end = a.path[a.path.length - 1];
        if (end) { a.x = end.x + 0.5; a.y = end.y + 0.5; a.path = []; }
        a.alpha = 1;
      } else {
        a.say(pick(SAYINGS.hello), 4000);
        sim.log('👋', `${ag.name} (${ag.kindLabel}) walked in`);
      }
      continue;
    }
    const prev = a.data.status;
    const prevCi = a.data.pr && a.data.pr.checks && a.data.pr.checks.state;
    a.data = ag;
    const ci = ag.pr && ag.pr.state === 'OPEN' && ag.pr.checks && ag.pr.checks.state;
    if (ci === 'failing' && prevCi && prevCi !== 'failing') {
      a.say(`❌ CI failed: ${ag.pr.checks.failing[0] || 'checks'}`, 5000, 'alert');
      sim.log('❌', `CI failed on ${ag.name}'s PR #${ag.pr.number}${ag.pr.checks.failing[0] ? ' (' + ag.pr.checks.failing[0] + ')' : ''}`);
      sim.emit('ci-failed', ag);
    } else if (ci === 'passing' && prevCi && prevCi !== 'passing') {
      a.say('✅ All checks green!', 4000);
      sim.log('✅', `Checks passed on ${ag.name}'s PR #${ag.pr.number}`);
    }
    a.look = lookFor(ag.key || ag.name, ag.look);
    if (prev !== ag.status) {
      a.say(pick(SAYINGS[ag.status]), 4500);
      sim.log(STATUS[ag.status].icon, `${ag.name} ${ag.status === 'working' ? 'started working' : ag.status === 'review' ? 'is ready for review' : ag.status === 'blocked' ? 'needs you' : 'is taking a break'}${ag.git && ag.git.branch ? ' on ' + ag.git.branch : ''}`);
      if (modeFor(prev) !== modeFor(ag.status)) retarget(a);
      if (ag.status === 'blocked') sim.emit('blocked', ag);
    }
  }
  for (const a of sim.actors.values()) {
    if (a.kind !== 'agent' || seen.has(a.id) || a.leaving) continue;
    a.leaving = true; release(a); a.say(pick(SAYINGS.bye), 3000);
    sim.log('🚪', `${a.data.name} left the office`);
    a.goTo(ENTRY.x, ENTRY.y);
    if (sim.selected === a.id) sim.select(null);
  }
  firstSync = false;
  sim.emit('agents', sim.agents);
}

let polling = false;
async function poll() {
  if (polling) return; polling = true;
  try { sync(await api('/api/state' + (sim.demo ? '?demo=1' : ''))); sim.online = true; }
  catch { sim.online = false; sim.emit('offline'); }
  finally { polling = false; }
}
export function setDemo(on) {
  sim.demo = on;
  for (const a of sim.actors.values()) if (a.kind === 'agent') { release(a); sim.actors.delete(a.id); }
  sim.agents = []; sim.select(null);
  firstSync = true;
  poll();
}
sim.select = (id) => { sim.selected = id; sim.emit('select', id ? sim.agent(id) : null); };
sim.focus = (id) => {
  const a = sim.actors.get(id); if (!a) return;
  const [wx, wy] = iso(a.x, a.y);
  const zoom = Math.max(app.cam.zoom, 1.3);
  // keep the agent clear of the inspector panel on the right
  const shift = app.w > 900 ? 190 / zoom : 0;
  app.camTarget = { x: wx + shift, y: wy - 20, zoom };
};

// ---------------------------------------------------------------- per-frame
function update(dt, env) {
  const now = performance.now();
  // camera glide
  if (app.camTarget) {
    const k = Math.min(1, dt * 5);
    for (const p of ['x', 'y', 'zoom']) app.cam[p] += (app.camTarget[p] - app.cam[p]) * k;
    if (Math.abs(app.cam.x - app.camTarget.x) < 0.5 && Math.abs(app.cam.zoom - app.camTarget.zoom) < 0.01) app.camTarget = null;
  }
  const occupied = new Map();
  for (const a of sim.actors.values()) {
    a.step(dt);
    if (a.think) a.think(dt, now);
    if (a.leaving && a.alpha <= 0.01 && !a.path.length) { sim.actors.delete(a.id); continue; }
    if (a.kind === 'agent' && !a.leaving) {
      if (a.mode === 'idle' && a.arrived && now > a.idleUntil) retarget(a);
      if (a.data.status === 'blocked' && a.arrived && (!a.bubble || now > a.bubble.until) && (!a.nagAt || now > a.nagAt)) { a.nagAt = now + 22000; if (a.nagged) a.say(pick(SAYINGS.stillBlocked), 3500); a.nagged = true; }
    }
    if (a.spot && !a.path.length) occupied.set(a.spot.key, a);
  }
  // furniture reacts to who is using it
  env.screenOn = (f, slot) => {
    if (slot === 'pr') return sim.agents.some((g) => g.status === 'review');
    if (slot === 'tv') return [...sim.actors.values()].some((a) => a.spot && a.spot.room === 'lounge' && a.arrived);
    if (slot === 'game') return occupied.has(f.id + ':0');
    const a = occupied.get(f.id + ':' + slot);
    return !!(a && a.kind === 'agent' && a.data.status === 'working');
  };
  env.prs = sim.agents.filter((g) => g.status === 'review').map((g) => {
    const ck = g.pr && g.pr.checks, rd = g.pr && g.pr.reviewDecision;
    const color = ck && ck.state === 'failing' ? '#ff4d5e' : ck && ck.state === 'pending' ? '#ffcf5a' : rd === 'APPROVED' || (ck && ck.state === 'passing') ? '#4cd964' : rd === 'CHANGES_REQUESTED' ? '#ff9f43' : '#ffcf5a';
    return { color, len: ((g.name.length * 7) % 10) / 10 };
  });
  env.ciFailing = sim.agents.some((g) => g.pr && g.pr.state === 'OPEN' && g.pr.checks && g.pr.checks.state === 'failing');
  for (const a of occupied.values()) if (a.spot) env.busyItems.add(a.spot.fid);

  const z = app.cam.zoom;
  for (const a of sim.actors.values()) {
    env.extra.push({ x0: a.x - 0.3, y0: a.y - 0.3, x1: a.x + 0.3, y1: a.y + 0.3, layer: 2, draw: (ctx) => drawActor(ctx, a, now) });
  }
  env.overlays.push((ctx) => {
    const k = Math.max(0.85, 1 / z) * 0.95;
    const list = [...sim.actors.values()].sort((p, q) => (p.x + p.y) - (q.x + q.y));
    layoutTags(ctx, list, k);
    for (const a of list) if (sim.selected !== a.id) drawTag(ctx, a, k, now);
    for (const a of list) if (sim.selected === a.id) drawTag(ctx, a, k, now);
    for (const a of list) if (a.bubble && now < a.bubble.until) drawBubble(ctx, a, k, now);
  });
}

function drawActor(ctx, a, now) {
  const [sx, sy] = iso(a.x, a.y);
  const t = app.t;
  const o = { facing: a.facing, pose: a.pose, phase: a.phase, t, alpha: a.alpha, blinkSeed: a.blinkSeed };
  if (a.kind === 'agent') {
    const working = a.data.status === 'working';
    o.typing = working && a.spot && a.spot.act === 'work' && a.arrived;
    o.highlight = sim.selected === a.id ? '#ffd23f' : a.data.status === 'blocked' ? `rgba(255,77,94,${0.5 + 0.5 * Math.sin(t * 6)})` : null;
    o.mood = a.data.status === 'blocked' ? 'sad' : null;
    if (a.arrived && a.spot && ['coffee', 'drink'].includes(a.spot.act)) o.prop = 'coffee';
    if (a.arrived && a.spot && a.spot.act === 'review') o.prop = null;
  } else if (a.drawOpts) {
    if (a.drawOpts.prop) o.prop = a.drawOpts.prop;
    if (a.drawOpts.pose && !a.path.length) o.pose = a.drawOpts.pose;
  }
  switch (a.render) {
    case 'cat': drawCat(ctx, sx, sy, o); break;
    case 'duck': drawDuck(ctx, sx, sy, o); break;
    case 'roomba': drawRoomba(ctx, sx, sy, o); break;
    case 'yeti': drawYeti(ctx, sx, sy, o); break;
    default: drawPerson(ctx, sx, sy, a.look, o);
  }
  if (a.pose === 'nap' || (a.kind === 'agent' && a.spot && a.spot.act === 'nap' && a.arrived)) {
    ctx.fillStyle = 'rgba(120,140,200,0.9)'; ctx.font = 'bold 10px system-ui';
    const k = (t * 0.8) % 1; ctx.globalAlpha = 1 - k; ctx.fillText('z', sx + 8 + k * 8, sy - 40 - k * 14); ctx.fillText('Z', sx + 14 + k * 6, sy - 50 - k * 12); ctx.globalAlpha = 1;
  }
}

function headY(a) { return a.render === 'cat' || a.render === 'roomba' ? 26 : a.render === 'duck' ? 46 : a.render === 'yeti' ? 62 : a.pose === 'sit' || a.pose === 'nap' ? 45 : 52; }

// Nudge name tags upward so neighbours at adjacent desks stay readable.
function layoutTags(ctx, list, k) {
  ctx.font = '600 11px ui-rounded, system-ui, sans-serif';
  const placed = [];
  for (const a of [...list].reverse()) {
    const [sx, sy0] = iso(a.x, a.y);
    const name = a.kind === 'agent' ? a.data.name : a.name;
    const w = (ctx.measureText(name).width + 22) * k, h = 17 * k;
    let y = sy0 - headY(a);
    for (let guard = 0; guard < 8; guard++) {
      const hit = placed.find((r) => Math.abs(r.x - sx) < (r.w + w) / 2 + 2 && Math.abs(r.y - y) < h + 1);
      if (!hit) break;
      y = hit.y - h - 2;
    }
    placed.push({ x: sx, y, w });
    a.tagY = y;
  }
}

function drawTag(ctx, a, k, now) {
  if (a.alpha < 0.05 || a.hideTag) return;
  const [sx] = iso(a.x, a.y);
  const sy = a.tagY ?? iso(a.x, a.y)[1] - headY(a);
  ctx.save();
  ctx.globalAlpha = a.alpha;
  ctx.translate(sx, sy); ctx.scale(k, k);
  const name = a.kind === 'agent' ? a.data.name : a.name;
  ctx.font = '600 11px ui-rounded, system-ui, sans-serif';
  const tw = ctx.measureText(name).width;
  const w = tw + (a.kind === 'agent' ? 22 : 12), h = 17;
  const sel = sim.selected === a.id;
  roundRect(ctx, -w / 2, -h, w, h, 8.5);
  ctx.fillStyle = sel ? '#ffd23f' : a.kind === 'agent' ? 'rgba(20,22,30,0.82)' : 'rgba(80,60,20,0.75)'; ctx.fill();
  ctx.fillStyle = sel ? '#1a1a1a' : '#fff';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(name, -w / 2 + (a.kind === 'agent' ? 16 : 6), -h / 2 + 0.5);
  if (a.kind === 'agent') {
    const st = STATUS[a.data.status] || STATUS.idle;
    ellipse(ctx, -w / 2 + 9, -h / 2, 3.6, 3.6, st.color);
    if (a.data.status === 'blocked') {
      const p = 1 + Math.sin(app.t * 6) * 0.12;
      ctx.save(); ctx.translate(0, -h - 13); ctx.scale(p, p);
      ellipse(ctx, 0, 0, 9, 9, '#ff4d5e'); ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('!', 0, 1);
      ctx.restore();
    } else if (a.data.status === 'review' && a.arrived) {
      ctx.font = '12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🔍', 0, -h - 10);
    }
  }
  ctx.restore();
}

function wrap(ctx, text, max) {
  const words = String(text).split(' '); const lines = []; let line = '';
  for (const w of words) { const test = line ? line + ' ' + w : w; if (ctx.measureText(test).width > max && line) { lines.push(line); line = w; } else line = test; }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}
function drawBubble(ctx, a, k, now) {
  const b = a.bubble;
  const [sx, sy0] = iso(a.x, a.y);
  const sy = (a.tagY ?? sy0 - headY(a)) - 22 - (a.kind === 'agent' && a.data.status === 'blocked' ? 18 : 0);
  const fadeIn = Math.min(1, (now - b.born) / 180), fadeOut = Math.min(1, (b.until - now) / 300);
  ctx.save();
  ctx.globalAlpha = Math.min(fadeIn, fadeOut) * a.alpha;
  ctx.translate(sx, sy); ctx.scale(k * (0.9 + 0.1 * fadeIn), k * (0.9 + 0.1 * fadeIn));
  ctx.font = '500 11.5px ui-rounded, system-ui, sans-serif';
  const lines = wrap(ctx, b.text, 170);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 18, h = lines.length * 15 + 10;
  roundRect(ctx, -w / 2, -h - 7, w, h, 9);
  ctx.fillStyle = b.tone === 'npc' ? '#fff6d6' : b.tone === 'alert' ? '#ffe3e6' : '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2; ctx.fill(); ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(0, 0); ctx.lineTo(6, -8); ctx.fill();
  ctx.fillStyle = '#1d1f27'; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
  lines.forEach((l, i) => ctx.fillText(l, 0, -h - 7 + 6 + i * 15));
  ctx.restore();
}

// ---------------------------------------------------------------- picking
export function actorAt(px, py) {
  let best = null, bestDepth = -Infinity;
  const z = app.cam.zoom;
  for (const a of sim.actors.values()) {
    if (a.kind !== 'agent' || a.alpha < 0.3) continue;
    const [wx, wy] = iso(a.x, a.y);
    const [sx, sy] = worldToScreen(wx, wy);
    const top = sy - (headY(a) + 4) * z;
    if (px > sx - 13 * z && px < sx + 13 * z && py > top && py < sy + 5 * z) {
      if (a.x + a.y > bestDepth) { best = a; bestDepth = a.x + a.y; }
    }
  }
  return best;
}

export function init() {
  app.hooks.frame.push(update);
  app.hooks.click.push({ click(e) {
    const a = actorAt(e.clientX, e.clientY);
    if (a) { sim.select(a.id); return true; }
    if (sim.selected) sim.select(null);
    return false;
  } });
  app.hooks.hover.push((e) => { document.getElementById('scene').classList.toggle('pointer', !!actorAt(e.clientX, e.clientY)); });
  sim.demo = !!(app.config && app.config.demo);
  poll();
  setInterval(poll, 2000);
}
