// Rename agents and dress them up. Saved server-side so names stick across sessions.
import { api } from './main.js';
import { sim } from './sim.js';
import { esc, toast, avatar } from './ui.js';
import { lookFor, SKINS, HAIRS, SHIRTS, PANTS, HAIR_STYLES, ACCESSORIES } from './people.js';

let open = false;

function swatches(field, colors, cur) {
  return `<div class="swatches" data-field="${field}">${colors.map((c) => `<button class="sw ${c === cur ? 'on' : ''}" data-v="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`;
}
function choices(field, list, cur) {
  return `<div class="choices" data-field="${field}">${list.map((v) => `<button class="choice ${v === cur ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</div>`;
}

async function saveLook(agent, look) {
  agent.look = look;
  const actor = sim.actors.get(agent.id);
  if (actor) actor.look = lookFor(agent.key, look);
  await api('/api/prefs', { key: agent.key, look });
}

function render({ panel, agent }) {
  const box = panel.querySelector('.ins-extra');
  if (!box) return;
  const look = lookFor(agent.key, agent.look);
  box.innerHTML = `
    <button class="link toggle-custom">${open ? '▾' : '▸'} 🎨 Customize ${esc(agent.name)}</button>
    ${open ? `<div class="custom">
      <label class="field">Name <div class="row"><input class="name" maxlength="24" value="${esc(agent.name)}"><button class="btn save-name">Save</button></div></label>
      <div class="field">Shirt ${swatches('shirt', SHIRTS, look.shirt)}</div>
      <div class="field">Hair ${swatches('hair', HAIRS, look.hair)}</div>
      <div class="field">Hairstyle ${choices('style', HAIR_STYLES, look.style)}</div>
      <div class="field">Skin ${swatches('skin', SKINS, look.skin)}</div>
      <div class="field">Pants ${swatches('pants', PANTS, look.pants)}</div>
      <div class="field">Accessory ${choices('acc', ACCESSORIES, look.acc)}</div>
      <button class="link reset">Reset look</button>
    </div>` : ''}`;
  box.querySelector('.toggle-custom').onclick = () => { open = !open; render({ panel, agent }); };
  if (!open) return;
  const nameInput = box.querySelector('.name');
  const saveName = async () => {
    const name = nameInput.value.trim();
    if (!name || name === agent.name) return;
    await api('/api/prefs', { key: agent.key, name });
    agent.name = name;
    panel.querySelector('.ins-name').textContent = name;
    toast(`Say hello to ${name} 👋`, 'ok');
    nameInput.blur();
  };
  box.querySelector('.save-name').onclick = saveName;
  nameInput.onkeydown = (e) => { if (e.key === 'Enter') saveName(); e.stopPropagation(); };
  box.querySelectorAll('[data-field]').forEach((group) => {
    group.querySelectorAll('button').forEach((b) => (b.onclick = async () => {
      const next = { ...lookFor(agent.key, agent.look), [group.dataset.field]: b.dataset.v };
      group.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      avatar(panel.querySelector('.ins-avatar'), lookFor(agent.key, next));
      await saveLook(agent, next);
    }));
  });
  box.querySelector('.reset').onclick = async () => { await saveLook(agent, null); render({ panel, agent }); avatar(panel.querySelector('.ins-avatar'), lookFor(agent.key, null)); };
}

export function init() { sim.on('inspector', render); }
