// When a PR merges: confetti, cheers, and the whole idle team heads to the bar.
import { app, worldToScreen } from './main.js';
import { sim, party } from './sim.js';
import { iso } from './iso.js';
import { toast } from './ui.js';

const COLORS = ['#ff4d5e', '#ffd23f', '#3ddc84', '#5ab0ff', '#b56cff', '#ff8a3d', '#ffffff'];
const CHEERS = ['🎉 Let’s gooo!', 'Ship it! 🚢', 'Drinks on {name}! 🍻', 'Merged! Legend.', 'That’s going in the changelog 📝', '👏👏👏'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let bits = [];        // screen-space confetti
const prevState = new Map();
const done = new Set(JSON.parse(localStorage.getItem('celebrated') || '[]'));
function remember(key) {
  done.add(key);
  localStorage.setItem('celebrated', JSON.stringify([...done].slice(-200)));
}

function burst(x, y, n, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2 * spread, v = 250 + Math.random() * 420;
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 14,
      w: 5 + Math.random() * 5, h: 3 + Math.random() * 3, c: pick(COLORS), life: 3 + Math.random() * 1.8 });
  }
}

export function celebrate(agent) {
  const a = sim.actors.get(agent.id);
  const num = agent.pr ? `#${agent.pr.number}` : '';
  sim.log('🎉', `${agent.name}'s PR ${num} was merged!`);
  toast(`🎉 ${agent.name}'s PR ${num} just merged!`, 'ok', 5000);
  sim.emit('celebrate', agent);
  if (a) {
    a.say(`🎉 PR ${num} merged!`, 6000);
    const [wx, wy] = iso(a.x, a.y);
    const [sx, sy] = app.view3d && app.view3d.active ? app.view3d.project(a.x, a.y, 1.3) : worldToScreen(wx, wy - 40);
    burst(sx, sy, 140);
    party(a);
  }
  // a couple of extra pops across the screen
  setTimeout(() => burst(app.w * 0.25, app.h * 0.45, 70), 350);
  setTimeout(() => burst(app.w * 0.75, app.h * 0.45, 70), 650);
  // the team cheers, the idle ones join the party
  let delay = 900;
  for (const o of sim.actors.values()) {
    if (o.kind !== 'agent' || o === a || o.leaving) continue;
    if (o.data.status !== 'working' && Math.random() < 0.8) {
      setTimeout(() => o.say(pick(CHEERS).replace('{name}', agent.name), 3500), delay);
      delay += 500 + Math.random() * 600;
      if (o.data.status === 'idle') party(o);
    }
  }
}

function check(agents) {
  for (const ag of agents) {
    const pr = ag.pr;
    if (!pr || !pr.url) continue;
    const key = pr.url;
    const was = prevState.get(key);
    prevState.set(key, pr.state);
    if (pr.state !== 'MERGED' || done.has(key)) continue;
    const recent = pr.mergedAt && Date.now() - Date.parse(pr.mergedAt) < 15 * 60 * 1000;
    if (was === 'OPEN' || recent) { remember(key); celebrate(ag); }
  }
}

function drawConfetti(ctx, dt) {
  if (!bits.length) return;
  for (const b of bits) {
    b.vy += 520 * dt; b.vx *= 1 - dt * 0.9; b.vy *= 1 - dt * 0.6;
    b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; b.life -= dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, b.life));
    ctx.translate(b.x, b.y); ctx.rotate(b.r);
    ctx.scale(1, Math.cos(b.r * 1.7));
    ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.restore();
  }
  bits = bits.filter((b) => b.life > 0 && b.y < app.h + 40);
}

export function init() {
  sim.on('agents', check);
  app.hooks.post.push(drawConfetti);
  // P for a test party
  app.hooks.key.push((e) => {
    if ((e.key === 'p' || e.key === 'P') && !app.editing) {
      const ag = sim.agents.find((x) => x.id === sim.selected) || sim.agents[0];
      if (ag) celebrate({ ...ag, pr: ag.pr || { number: 42 } });
    }
  });
}
