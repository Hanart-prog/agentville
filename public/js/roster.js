// Top bar status counts, the roster drawer and the "needs you" queue.
import { app } from './main.js';
import { sim, STATUS, setDemo } from './sim.js';
import { esc, el, ago, toast } from './ui.js';

const counts = document.getElementById('counts');
const actions = document.getElementById('actions');
const drawer = el('<aside id="roster" class="panel hidden"></aside>');
document.body.appendChild(drawer);

export function button(html, title, onclick, order = 50) {
  const b = el(`<button class="btn tb" title="${esc(title)}" style="order:${order}">${html}</button>`);
  b.onclick = onclick;
  actions.appendChild(b);
  return b;
}

const needsBtn = button('🙋 <span>Needs you</span> <b class="badge">0</b>', 'Jump to the next agent waiting on you (N)', () => nextBlocked(), 10);
const rosterBtn = button('👥 <span>Roster</span>', 'Show all agents (R)', () => toggleRoster(), 20);
let blockedIdx = 0;

function nextBlocked() {
  const list = sim.agents.filter((a) => a.status === 'blocked');
  if (!list.length) { toast('Nobody is waiting on you. Nice. ☕'); return; }
  const a = list[blockedIdx++ % list.length];
  sim.select(a.id);
}
function toggleRoster(force) {
  const open = force ?? drawer.classList.contains('hidden');
  drawer.classList.toggle('hidden', !open);
  rosterBtn.classList.toggle('on', open);
  if (open) renderRoster();
}

function renderCounts() {
  const n = { working: 0, review: 0, blocked: 0, idle: 0 };
  for (const a of sim.agents) n[a.status] = (n[a.status] || 0) + 1;
  counts.innerHTML = Object.keys(n).map((k) => `<span class="count" style="--c:${STATUS[k].color}" title="${STATUS[k].label}"><i></i>${n[k]} <em>${k === 'idle' ? 'chilling' : k === 'blocked' ? 'need you' : k}</em></span>`).join('')
    + (sim.demo ? '<span class="chip demo">DEMO CREW</span>' : '')
    + (sim.online === false ? '<span class="chip warn">server offline</span>' : '');
  needsBtn.querySelector('.badge').textContent = n.blocked;
  needsBtn.classList.toggle('alerting', n.blocked > 0);
  document.title = (n.blocked ? `(${n.blocked}) ` : '') + 'Agentville';
}

const ORDER = ['blocked', 'review', 'working', 'idle'];
function renderRoster() {
  if (drawer.classList.contains('hidden')) return;
  const list = [...sim.agents].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name));
  drawer.innerHTML = `
    <div class="drawer-head"><b>Your agents</b><span class="muted">${sim.agents.length} in the office</span><button class="icon-btn close">✕</button></div>
    ${list.length ? '' : `<div class="empty">
        <p>No agents are running right now.</p>
        <p class="muted">Start <code>claude</code> or <code>codex</code> in a terminal and they'll walk in within a few seconds.</p>
      </div>`}
    <ul class="roster-list">
      ${list.map((a) => `<li data-id="${esc(a.id)}" class="${sim.selected === a.id ? 'sel' : ''}">
        <i style="--c:${STATUS[a.status].color}"></i>
        <div><b>${esc(a.name)}</b> <span class="chip kind ${esc(a.kind)}">${esc(a.kindLabel)}</span>
          <div class="muted small">${esc(a.git && a.git.branch ? a.git.branch : a.cwd || '')}</div>
          <div class="small ellipsis">${esc(a.blocked || a.doing || a.why || '')}</div></div>
        <span class="muted small">${a.lastActivity !== null && a.lastActivity !== undefined ? ago(a.lastActivity) : ''}</span>
      </li>`).join('')}
    </ul>
    ${app.config && app.config.hooks === false && sim.agents.some((a) => a.kind === 'claude') ? `<div class="tip">⚡ For exact “needs you” alerts from Claude Code, run<br><code>node server.js --install-hooks</code></div>` : ''}
    <div class="drawer-foot">
      <label class="toggle"><input type="checkbox" class="demo" ${sim.demo ? 'checked' : ''} ${app.config && app.config.demo ? 'disabled' : ''}> Show demo crew</label>
      ${sim.dormantCount ? `<label class="toggle"><input type="checkbox" class="dormant" ${localStorage.getItem('showDormant') === '1' ? 'checked' : ''}> Show ${sim.dormantCount} idle editor extension${sim.dormantCount > 1 ? 's' : ''} with no session</label>` : ''}
      <label class="toggle"><input type="checkbox" class="daynight" ${localStorage.getItem('daynight') !== '0' ? 'checked' : ''}> Day &amp; night follow your clock</label>
      <label class="toggle"><input type="checkbox" class="npcs" ${localStorage.getItem('npcs') !== '0' ? 'checked' : ''}> Visitors drop by (press V to summon one)</label>
      <label class="toggle"><input type="checkbox" class="notify" ${localStorage.getItem('notify') === '1' ? 'checked' : ''}> Notify me when someone is blocked</label>
    </div>`;
  drawer.querySelector('.close').onclick = () => toggleRoster(false);
  drawer.querySelectorAll('li[data-id]').forEach((li) => (li.onclick = () => sim.select(li.dataset.id)));
  drawer.querySelector('.demo').onchange = (e) => { setDemo(e.target.checked); toast(e.target.checked ? 'Say hi to the demo crew 👋' : 'Back to your real agents'); };
  const dorm = drawer.querySelector('.dormant');
  if (dorm) dorm.onchange = (e) => { localStorage.setItem('showDormant', e.target.checked ? '1' : '0'); };
  drawer.querySelector('.daynight').onchange = (e) => localStorage.setItem('daynight', e.target.checked ? '1' : '0');
  drawer.querySelector('.npcs').onchange = (e) => localStorage.setItem('npcs', e.target.checked ? '1' : '0');
  drawer.querySelector('.notify').onchange = async (e) => {
    if (e.target.checked && 'Notification' in window && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { e.target.checked = false; toast('Notifications are blocked in this browser', 'warn'); return; }
    }
    localStorage.setItem('notify', e.target.checked ? '1' : '0');
  };
}

export function init() {
  sim.on('agents', () => { renderCounts(); renderRoster(); });
  sim.on('offline', renderCounts);
  sim.on('select', renderRoster);
  sim.on('blocked', (a) => {
    if (localStorage.getItem('notify') === '1' && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
      // keep it vague: notifications show on the lock screen, and commands can contain secrets
      const n = new Notification(`${a.name} needs you`, { body: `${a.name} is waiting for you in ${a.git && a.git.repo ? a.git.repo : 'their terminal'}.`, tag: 'blocked-' + a.id });
      n.onclick = () => { window.focus(); sim.select(a.id); };
    }
  });
  app.hooks.key.push((e) => {
    if (e.key === 'n' || e.key === 'N') nextBlocked();
    if ((e.key === 'r' || e.key === 'R') && !app.editing) toggleRoster();
  });
  renderCounts();
  // first-run nudge when the office is empty
  setTimeout(() => {
    if (!sim.agents.length && !sim.demo) toast('Office is empty — start an agent in a terminal, or turn on the demo crew in 👥 Roster', 'info', 7000);
  }, 3500);
}
