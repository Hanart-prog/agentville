// HTML panels: agent inspector and toasts.
import { app, api } from './main.js';
import { sim, STATUS } from './sim.js';
import { drawPerson, lookFor } from './people.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function ago(sec) {
  if (sec === null || sec === undefined) return '—';
  if (sec < 60) return `${Math.round(sec)}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m`;
  return `${Math.floor(sec / 86400)}d ${Math.floor((sec % 86400) / 3600)}h`;
}
export function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

// ---------------------------------------------------------------- toasts
export function toast(msg, kind = 'info', ms = 4200) {
  let box = document.getElementById('toasts');
  if (!box) { box = el('<div id="toasts"></div>'); document.body.appendChild(box); }
  const t = el(`<div class="toast ${kind}">${esc(msg)}</div>`);
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms);
}

// ---------------------------------------------------------------- avatar
export function avatar(canvas, look, facing = 'S') {
  const c = canvas.getContext('2d');
  const d = window.devicePixelRatio || 1;
  canvas.width = canvas.clientWidth * d; canvas.height = canvas.clientHeight * d;
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  drawPerson(c, canvas.clientWidth / 2, canvas.clientHeight - 6, look, { facing, scale: 1.7, t: 0, noShadow: true });
}

// ---------------------------------------------------------------- inspector
const panel = el('<aside id="inspector" class="panel hidden" aria-live="polite"></aside>');
document.body.appendChild(panel);
let shownId = null, expanded = false;

function row(k, v, cls = '') { return v === null || v === undefined || v === '' ? '' : `<div class="kv"><span>${k}</span><b class="${cls}">${v}</b></div>`; }

function checksHTML(c) {
  const parts = [];
  if (c.passed) parts.push(`<span class="ck ok">✅ ${c.passed} passed</span>`);
  if (c.failed) parts.push(`<span class="ck bad">❌ ${c.failed} failed</span>`);
  if (c.pending) parts.push(`<span class="ck wait">⏳ ${c.pending} running</span>`);
  return parts.join(' ') + (c.failing && c.failing.length ? `<div class="muted small">failing: ${esc(c.failing.slice(0, 3).join(', '))}</div>` : '');
}

export function renderInspector(a) {
  if (!a) { panel.classList.add('hidden'); shownId = null; return; }
  if (shownId !== a.id) expanded = false;
  shownId = a.id;
  const st = STATUS[a.status] || STATUS.idle;
  const g = a.git || {};
  const pr = a.pr;
  const task = a.task || 'No prompt found yet — say hi in the terminal.';
  const long = task.length > 220;
  panel.innerHTML = `
    <div class="ins-head">
      <canvas class="ins-avatar"></canvas>
      <div class="ins-title">
        <div class="ins-name">${esc(a.name)}</div>
        <div class="ins-sub"><span class="chip kind ${esc(a.kind)}">${esc(a.kindLabel)}</span>${a.model ? `<span class="muted">${esc(a.model)}</span>` : ''}</div>
        <div class="pill" style="--c:${st.color}">${st.icon} ${st.label}</div>${a.exact ? ' <span class="chip exact" title="Status comes straight from Claude Code hooks">⚡ live</span>' : ''}
      </div>
      <button class="icon-btn close" title="Close (Esc)">✕</button>
    </div>
    ${a.blocked ? `<div class="alert"><b>🚧 Blocked</b><div>${esc(a.blocked)}</div><small>Attach to answer ${esc(a.name)} in the terminal.</small></div>` : ''}
    <section>
      <h4>Working on</h4>
      <p class="task ${long && !expanded ? 'clamp' : ''}">${esc(task)}</p>
      ${long ? `<button class="link more">${expanded ? 'Show less' : 'Show more'}</button>` : ''}
    </section>
    ${a.doing ? `<section><h4>Right now</h4><p class="mono doing">${esc(a.doing)}</p></section>` : ''}
    ${a.said ? `<section><h4>Last said</h4><p class="said">“${esc(a.said)}”</p></section>` : ''}
    <section class="grid">
      ${row('Status', esc(a.why))}
      ${row('Repo', esc(g.repo))}
      ${row('Branch', esc(g.branch), 'mono branch')}
      ${g.untrustedFilters ? row('Uncommitted', '<span class="muted">not checked: this repo defines its own git filters</span>') : ''}
      ${g.dirty !== undefined ? row('Uncommitted', g.dirty ? `${g.dirty} file${g.dirty > 1 ? 's' : ''}` : 'clean') : ''}
      ${g.ahead ? row('Ahead', `${g.ahead} commit${g.ahead > 1 ? 's' : ''} vs ${esc(g.base)}`) : ''}
      ${g.lastCommit ? row('Last commit', `${esc(g.lastCommit.subject)} <span class="muted">· ${esc(g.lastCommit.when)}</span>`) : ''}
      ${pr ? row('Pull request', `${/^https:\/\//.test(pr.url || '') ? `<a href="${esc(pr.url)}" target="_blank" rel="noopener noreferrer">#${esc(pr.number)}</a>` : `#${esc(pr.number)}`} ${esc(pr.title)} <span class="chip">${esc((pr.isDraft ? 'draft' : pr.state || '').toLowerCase())}</span>${pr.reviewDecision ? ` <span class="chip">${esc(pr.reviewDecision.toLowerCase().replace(/_/g, ' '))}</span>` : ''}`) : ''}
      ${pr && pr.checks ? row('Checks', checksHTML(pr.checks)) : ''}
    </section>
    ${pr && pr.reviews && pr.reviews.length ? `<section><h4>Review comments</h4>${pr.reviews.map((r) => `<div class="review ${esc((r.state || '').toLowerCase())}"><b>${esc(r.author || 'reviewer')}</b> <span class="chip">${esc((r.state || '').toLowerCase().replace(/_/g, ' '))}</span>${r.body ? `<p>${esc(r.body)}</p>` : ''}</div>`).join('')}</section>` : ''}
    <section class="grid small">
      ${row('Folder', esc(a.cwd), 'mono')}
      ${row('Runs in', esc(a.host) + (a.tty ? ` · ${esc(a.tty)}` : ''))}
      ${row('PID', a.pid)}
      ${row('Up for', ago(a.uptime))}
      ${row('Last activity', a.lastActivity !== null ? ago(a.lastActivity) + ' ago' : null)}
      ${row('CPU', a.cpu !== undefined ? a.cpu + '%' : null)}
    </section>
    <div class="ins-actions">
      <button class="btn primary attach">⌨️ Attach</button>
      <button class="btn folder">📁 Open folder</button>
      <button class="btn copy" title="Copy folder path">📋</button>
    </div>
    <div class="ins-extra"></div>`;
  panel.classList.remove('hidden');
  const actor = sim.actors.get(a.id);
  avatar(panel.querySelector('.ins-avatar'), actor ? actor.look : lookFor(a.key, a.look));
  panel.querySelector('.close').onclick = () => sim.select(null);
  const more = panel.querySelector('.more');
  if (more) more.onclick = () => { expanded = !expanded; renderInspector(a); };
  panel.querySelector('.attach').onclick = async () => {
    const r = await api('/api/attach', { id: a.id, demo: sim.demo });
    toast(r.message || (r.ok ? 'Attached' : 'Could not attach'), r.ok ? 'ok' : 'warn');
  };
  panel.querySelector('.folder').onclick = async () => { const r = await api('/api/open-folder', { id: a.id, demo: sim.demo }); if (!r.ok) toast(r.message, 'warn'); };
  panel.querySelector('.copy').onclick = async () => { try { await navigator.clipboard.writeText(a.cwd || ''); toast('Path copied'); } catch { toast(a.cwd || ''); } };
  sim.emit('inspector', { panel, agent: a });
}

export function init() {
  sim.on('select', (a) => { renderInspector(a); if (a) sim.focus(a.id); });
  sim.on('agents', () => {
    if (!shownId) return;
    const a = sim.agent(shownId);
    // don't re-render while the user is typing in the panel
    if (a && !panel.contains(document.activeElement)) renderInspector(a);
  });
  app.hooks.key.push((e) => { if (e.key === 'Escape') sim.select(null); });
}
