// Hire: open a new agent in a fresh terminal window. Feed: what just happened.
import { app, api } from './main.js';
import { sim } from './sim.js';
import { button } from './roster.js';
import { el, esc, toast } from './ui.js';

// ---------------------------------------------------------------- hire
const modal = el(`<div id="hire" class="modal hidden"><div class="modal-card narrow">
  <div class="modal-head"><b>➕ Hire an agent</b><span class="muted">Opens a new terminal window and starts the agent in that folder</span><button class="icon-btn close">✕</button></div>
  <form class="hire-form">
    <label class="field">Project folder<input name="dir" list="hire-dirs" placeholder="~/code/my-app" autocomplete="off" required></label>
    <datalist id="hire-dirs"></datalist>
    <div class="field">Agent
      <div class="choices kinds">
        <button type="button" class="choice on" data-k="claude">Claude Code</button>
        <button type="button" class="choice" data-k="codex">Codex</button>
        <button type="button" class="choice" data-k="gemini">Gemini CLI</button>
        <button type="button" class="choice" data-k="aider">Aider</button>
      </div>
    </div>
    <p class="muted small">They’ll walk in through the front door once the process starts. Give each agent its own git worktree so they don’t step on each other.</p>
    <div class="row-end"><button type="button" class="btn cancel">Cancel</button><button class="btn primary go">Hire</button></div>
  </form></div></div>`);
document.body.appendChild(modal);
let kind = 'claude';

function open(show) {
  modal.classList.toggle('hidden', !show);
  if (!show) return;
  const dirs = [...new Set(sim.agents.map((a) => a.git && a.git.root || a.cwd).filter((d) => d && d !== '/' && !d.startsWith('~/code')))];
  if (!dirs.length && app.config && app.config.home) dirs.push(app.config.home);
  modal.querySelector('#hire-dirs').innerHTML = dirs.map((d) => `<option value="${esc(d)}">`).join('');
  const input = modal.querySelector('[name=dir]');
  if (!input.value && dirs[0]) input.value = dirs[0];
  setTimeout(() => input.focus(), 50);
}

modal.querySelector('.close').onclick = () => open(false);
modal.querySelector('.cancel').onclick = () => open(false);
modal.onclick = (e) => { if (e.target === modal) open(false); };
modal.querySelectorAll('.kinds .choice').forEach((b) => (b.onclick = () => {
  kind = b.dataset.k;
  modal.querySelectorAll('.kinds .choice').forEach((x) => x.classList.toggle('on', x === b));
}));
modal.querySelector('form').onsubmit = async (e) => {
  e.preventDefault();
  const dir = modal.querySelector('[name=dir]').value;
  const btn = modal.querySelector('.go');
  btn.disabled = true;
  try {
    const r = await api('/api/hire', { dir, kind });
    toast(r.message || (r.ok ? 'Hired!' : 'Could not hire'), r.ok ? 'ok' : 'warn', 6000);
    if (r.ok) open(false);
  } finally { btn.disabled = false; }
};
modal.querySelector('form').addEventListener('keydown', (e) => e.stopPropagation());

// ---------------------------------------------------------------- activity feed
const feed = el('<div id="feed"><button class="feed-toggle" title="Activity">📰</button><ul></ul></div>');
document.body.appendChild(feed);
const list = feed.querySelector('ul');
feed.querySelector('.feed-toggle').onclick = () => {
  feed.classList.toggle('collapsed');
  localStorage.setItem('feed', feed.classList.contains('collapsed') ? '0' : '1');
};
if (localStorage.getItem('feed') === '0') feed.classList.add('collapsed');

function addEvent({ icon, text, at }) {
  const t = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const li = el(`<li><span>${icon}</span><div>${esc(text)}</div><time>${t}</time></li>`);
  list.prepend(li);
  while (list.children.length > 7) list.lastElementChild.remove();
}

export function init() {
  if (app.config && app.config.actions !== false && ['darwin', 'linux', 'win32'].includes(app.config.platform)) button('➕ <span>Hire</span>', 'Start a new agent in a new terminal window', () => open(true), 35);
  sim.on('event', addEvent);
  app.hooks.key.push((e) => { if (e.key === 'Escape') open(false); });
}
