// Ambient office sound, synthesized live with Web Audio (no audio files). Off by default.
import { app } from './main.js';
import { sim } from './sim.js';
import { button } from './roster.js';
import { toast } from './ui.js';

let ac = null, master = null, ambience = null, on = localStorage.getItem('sound') === '1';
let noiseBuf = null;
const timers = { key: 0, pool: 3, pong: 0, coffee: new Set() };

function ensure() {
  if (ac) return ac;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = on ? 0.55 : 0; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = i % 2 ? w : last * 3.5; }
  return ac;
}
function noise({ dur = 0.05, gain = 0.2, type = 'bandpass', freq = 3000, q = 1, attack = 0.002, at = 0 } = {}) {
  const t = ac.currentTime + at;
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 1.5, dur + 0.05);
}
function tone({ freq = 660, dur = 0.3, gain = 0.15, type = 'sine', at = 0, slide = 0 } = {}) {
  const t = ac.currentTime + at;
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

const SFX = {
  key: () => noise({ dur: 0.035, gain: 0.05 + Math.random() * 0.04, freq: 2500 + Math.random() * 2500, q: 2 }),
  clack: () => { tone({ freq: 1900, dur: 0.06, gain: 0.12, type: 'triangle' }); noise({ dur: 0.04, gain: 0.1, freq: 4000, q: 4 }); },
  pong: () => tone({ freq: 900 + Math.random() * 120, dur: 0.07, gain: 0.08, type: 'sine' }),
  hiss: () => noise({ dur: 1.6, gain: 0.05, freq: 6000, q: 0.7, attack: 0.3 }),
  chime: () => { tone({ freq: 1318.5, dur: 0.5, gain: 0.12 }); tone({ freq: 1046.5, dur: 0.8, gain: 0.12, at: 0.18 }); },
  door: () => { tone({ freq: 784, dur: 0.6, gain: 0.1, type: 'triangle' }); tone({ freq: 622, dur: 0.9, gain: 0.1, type: 'triangle', at: 0.32 }); },
  fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.35, gain: 0.1, type: 'square', at: i * 0.11 })); tone({ freq: 1047, dur: 0.9, gain: 0.1, type: 'triangle', at: 0.45 }); noise({ dur: 0.25, gain: 0.25, freq: 2000, q: 0.5, at: 0.02 }); },
  buzz: () => tone({ freq: 110, dur: 0.6, gain: 0.12, type: 'sawtooth', slide: 0.8 }),
};

// soft room tone that changes with the theme
function setAmbience() {
  if (!ac) return;
  if (ambience) { try { ambience.src.stop(); } catch { } ambience = null; }
  const theme = app.office.themeId;
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  if (theme === 'london') { f.type = 'highpass'; f.frequency.value = 1800; g.gain.value = 0.05; }
  else if (theme === 'tropical') { f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0.06; }
  else if (theme === 'space') { f.type = 'lowpass'; f.frequency.value = 160; g.gain.value = 0.09; }
  else { f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0.025; }
  src.connect(f).connect(g).connect(master); src.start();
  ambience = { src, g, theme };
}

function tick(dt, env) {
  if (!on || !ac || ac.state !== 'running') return;
  if (!ambience || ambience.theme !== app.office.themeId) setAmbience();
  if (ambience && app.office.themeId === 'tropical') ambience.g.gain.value = 0.04 + 0.035 * (1 + Math.sin(app.t * 0.7));
  const actors = [...sim.actors.values()].filter((a) => a.kind === 'agent' && a.arrived && a.spot);
  const typists = actors.filter((a) => a.data.status === 'working' && a.spot.act === 'work').length;
  timers.key -= dt;
  if (typists && timers.key <= 0) { SFX.key(); timers.key = (0.06 + Math.random() * 0.25) / Math.min(3, Math.sqrt(typists)); }
  const at = (type) => actors.some((a) => app.office.find(a.spot.fid)?.type === type);
  timers.pool -= dt;
  if (at('pooltable') && timers.pool <= 0) { SFX.clack(); if (Math.random() < 0.5) setTimeout(() => on && SFX.clack(), 140); timers.pool = 3 + Math.random() * 6; }
  timers.pong -= dt;
  if (at('pingpong') && timers.pong <= 0) { SFX.pong(); timers.pong = 0.48 + Math.random() * 0.08; }
  for (const a of actors) {
    if (a.spot.act === 'coffee' && !timers.coffee.has(a.id)) { timers.coffee.add(a.id); SFX.hiss(); }
    if (a.spot.act !== 'coffee') timers.coffee.delete(a.id);
  }
}

function play(name) { if (on && ac && ac.state === 'running') SFX[name](); }

let btn;
function set(v) {
  on = v;
  localStorage.setItem('sound', on ? '1' : '0');
  btn.innerHTML = on ? '🔊' : '🔇';
  btn.classList.toggle('on', on);
  if (on) { ensure(); ac.resume(); master.gain.value = 0.55; setAmbience(); }
  else if (master) master.gain.value = 0;
}

export function init() {
  btn = button(on ? '🔊' : '🔇', 'Office sounds (M)', () => { set(!on); toast(on ? '🔊 Office sounds on' : '🔇 Muted'); }, 45);
  if (on) {
    // browsers only allow audio after a click
    const unlock = () => { set(true); window.removeEventListener('pointerdown', unlock); };
    window.addEventListener('pointerdown', unlock);
  }
  app.hooks.frame.push(tick);
  app.hooks.key.push((e) => { if (e.key === 'm' || e.key === 'M') { set(!on); toast(on ? '🔊 Office sounds on' : '🔇 Muted'); } });
  sim.on('blocked', () => play('chime'));
  sim.on('celebrate', () => play('fanfare'));
  sim.on('ci-failed', () => play('buzz'));
  sim.on('event', (e) => { if (/dropped by/.test(e.text)) play('door'); });
}
