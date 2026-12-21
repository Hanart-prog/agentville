// Characters: agents and visitors, drawn procedurally so every look is customizable.
import { ellipse, roundRect, hashStr } from './iso.js';

export const SKINS = ['#f6d7c3', '#eac2a0', '#d6a17d', '#b97f5a', '#8d5a3b', '#5e3a24'];
export const HAIRS = ['#1f1a17', '#4a2f1d', '#7a4a26', '#c98b3f', '#e3c27a', '#a33b2a', '#8c8c8c', '#3b4cc0', '#d94f8a'];
export const SHIRTS = ['#4f7fbf', '#e0794f', '#3fa66a', '#8a5cc2', '#d94f6b', '#2fb3b3', '#f2b134', '#555c6b', '#f4f1ea', '#1f3a5f'];
export const PANTS = ['#2d3442', '#3b4b63', '#5a4632', '#272727', '#6b7280'];
export const HAIR_STYLES = ['short', 'long', 'bun', 'curly', 'spiky', 'bald'];
export const ACCESSORIES = ['none', 'headphones', 'glasses', 'cap', 'beanie', 'bow'];

export function lookFor(seed, saved) {
  const h = hashStr(seed);
  const pick = (arr, k) => arr[(h >>> k) % arr.length];
  const base = {
    skin: pick(SKINS, 0), hair: pick(HAIRS, 3), style: pick(HAIR_STYLES, 7), shirt: pick(SHIRTS, 11),
    pants: pick(PANTS, 15), acc: (h >>> 19) % 3 === 0 ? pick(ACCESSORIES.slice(1), 21) : 'none',
  };
  return { ...base, ...(saved || {}) };
}

// (sx, sy) = screen position of the feet. facing: N E S W (grid directions).
export function drawPerson(ctx, sx, sy, look, o = {}) {
  const t = o.t || 0;
  const front = o.facing === 'S' || o.facing === 'E' || !o.facing;
  const dir = o.facing === 'S' || o.facing === 'W' ? -1 : 1;
  const pose = o.pose || 'stand';
  const walking = pose === 'walk';
  const sitting = pose === 'sit' || pose === 'nap';
  const s = o.scale || 1;
  ctx.save();
  ctx.translate(sx, sy);
  if (s !== 1) ctx.scale(s, s);
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;

  const bob = walking ? Math.abs(Math.sin(o.phase || 0)) * 1.5 : sitting ? 0 : Math.sin(t * 2) * 0.4;
  const lift = sitting ? 7 : 0;
  if (!o.noShadow) ellipse(ctx, 0, 0, 10, 4, 'rgba(0,0,0,0.22)');
  if (o.highlight) { ctx.strokeStyle = o.highlight; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 14, 6, 0, 0, 7); ctx.stroke(); }

  // legs
  ctx.fillStyle = look.pants;
  if (sitting) {
    ctx.fillRect(-5, -lift - 3, 4, 4); ctx.fillRect(1, -lift - 3, 4, 4);
    ctx.fillRect(-5 + dir * 3, -lift + 1, 4, 3); ctx.fillRect(1 + dir * 3, -lift + 1, 4, 3);
  } else {
    const sw = walking ? Math.sin(o.phase || 0) * 2.5 : 0;
    ctx.fillRect(-5, -11 - bob + sw * 0.3, 4, 11 - sw * 0.6); ctx.fillRect(1, -11 - bob - sw * 0.3, 4, 11 + sw * 0.6);
    ctx.fillStyle = '#2a2a2a'; ctx.fillRect(-5.5, -2 + sw * 0.3, 5, 2); ctx.fillRect(0.5, -2 - sw * 0.3, 5, 2);
  }
  const by = -lift - bob; // body base
  // torso
  ctx.fillStyle = look.shirt;
  roundRect(ctx, -7, by - 24, 14, 15, 4); ctx.fill();
  if (look.kind === 'guard' || look.kind === 'pm') { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-1, by - 23, 2, 12); }
  if (look.kind === 'intern') { ctx.strokeStyle = '#e33'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-4, by - 24); ctx.lineTo(0, by - 15); ctx.lineTo(4, by - 24); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-2, by - 15, 4, 4); }
  // arms
  const typing = o.typing && sitting;
  const swing = walking ? Math.sin(o.phase || 0) * 3 : 0;
  ctx.fillStyle = look.shirt;
  if (typing) {
    const k = Math.sin(t * 18) * 1.2;
    ctx.fillRect(-9, by - 22, 3, 7); ctx.fillRect(6, by - 22, 3, 7);
    ctx.fillStyle = look.skin; ctx.fillRect(-9 + dir * 2, by - 15 + k, 3, 3); ctx.fillRect(6 + dir * 2, by - 15 - k, 3, 3);
  } else if (o.wave) {
    ctx.fillRect(-9, by - 22, 3, 10);
    ctx.save(); ctx.translate(7.5, by - 21); ctx.rotate(-2.4 + Math.sin(t * 10) * 0.4); ctx.fillRect(-1.5, 0, 3, 10); ctx.fillStyle = look.skin; ctx.fillRect(-1.5, 9, 3, 3); ctx.restore();
    ctx.fillStyle = look.skin; ctx.fillRect(-9, by - 13, 3, 3);
  } else {
    ctx.fillRect(-9, by - 22 + swing * 0.3, 3, 10); ctx.fillRect(6, by - 22 - swing * 0.3, 3, 10);
    ctx.fillStyle = look.skin; ctx.fillRect(-9, by - 13 + swing * 0.3, 3, 3); ctx.fillRect(6, by - 13 - swing * 0.3, 3, 3);
  }
  // props in hand
  if (o.prop) drawProp(ctx, o.prop, dir * 9, by - 13, t);

  // head
  const hy = by - 31;
  ellipse(ctx, 0, hy, 7.5, 7.5, look.skin);
  drawHair(ctx, look, hy, front, dir);
  if (front) {
    const ex = dir * 1.6;
    const closed = pose === 'nap' || (Math.sin(t * 1.3 + (o.blinkSeed || 0)) > 0.985);
    ctx.fillStyle = '#222';
    if (closed) { ctx.fillRect(ex - 3.5, hy, 2.5, 0.8); ctx.fillRect(ex + 1, hy, 2.5, 0.8); }
    else { ctx.fillRect(ex - 3, hy - 1, 1.8, 2.2); ctx.fillRect(ex + 1.4, hy - 1, 1.8, 2.2); }
    ctx.fillStyle = 'rgba(255,120,120,0.35)'; ctx.fillRect(ex - 5, hy + 2, 2.5, 1.5); ctx.fillRect(ex + 3, hy + 2, 2.5, 1.5);
    if (o.mood === 'sad') { ctx.strokeStyle = '#6b3b2a'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(ex, hy + 5.5, 1.6, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    else { ctx.strokeStyle = '#6b3b2a'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(ex, hy + 2.6, 1.6, 0.2, Math.PI - 0.2); ctx.stroke(); }
  }
  drawAccessory(ctx, look, hy, front, dir);
  ctx.restore();
}

function drawHair(ctx, look, hy, front, dir) {
  const c = look.hair;
  ctx.fillStyle = c;
  switch (look.style) {
    case 'bald': if (!front) ellipse(ctx, 0, hy + 2, 6.5, 3, 'rgba(0,0,0,0.06)'); return;
    case 'long':
      ctx.beginPath(); ctx.arc(0, hy - 1, 8, Math.PI, 0); ctx.fill();
      ctx.fillRect(-8, hy - 1, 3.5, 10); ctx.fillRect(4.5, hy - 1, 3.5, 10);
      if (!front) ctx.fillRect(-8, hy - 1, 16, 10);
      break;
    case 'bun':
      ctx.beginPath(); ctx.arc(0, hy - 1, 7.8, Math.PI, 0); ctx.fill();
      ellipse(ctx, 0, hy - 9.5, 3.8, 3.4, c);
      if (!front) ellipse(ctx, 0, hy + 1, 7.5, 5, c);
      break;
    case 'curly':
      for (const [x, y] of [[-6, -3], [-3, -7], [1, -8], [5, -5], [7, -1], [-7.5, 1]]) ellipse(ctx, x, hy + y, 3.6, 3.6, c);
      if (!front) ellipse(ctx, 0, hy + 1, 7.5, 5.5, c);
      break;
    case 'spiky':
      ctx.beginPath(); ctx.moveTo(-8, hy - 1);
      for (let i = 0; i <= 6; i++) ctx.lineTo(-8 + i * 2.7, hy - (i % 2 ? 12 : 6));
      ctx.lineTo(8, hy - 1); ctx.closePath(); ctx.fill();
      if (!front) ellipse(ctx, 0, hy + 1, 7.5, 4.5, c);
      break;
    default: // short
      ctx.beginPath(); ctx.arc(0, hy - 1, 8, Math.PI, 0); ctx.fill();
      ctx.fillRect(dir > 0 ? -8 : 4, hy - 2, 4, 4);
      if (!front) ellipse(ctx, 0, hy + 0.5, 7.5, 4.5, c);
  }
}

function drawAccessory(ctx, look, hy, front, dir) {
  switch (look.acc) {
    case 'headphones':
      ctx.strokeStyle = '#222'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, hy - 1, 8.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ellipse(ctx, -8, hy + 1, 2.4, 3.4, '#e33'); ellipse(ctx, 8, hy + 1, 2.4, 3.4, '#e33'); break;
    case 'glasses':
      if (!front) return;
      ctx.strokeStyle = '#222'; ctx.lineWidth = 0.9;
      ctx.strokeRect(dir * 1.6 - 4.2, hy - 2, 3.4, 3); ctx.strokeRect(dir * 1.6 + 0.6, hy - 2, 3.4, 3); break;
    case 'cap':
      ctx.fillStyle = look.capColor || '#d33'; ctx.beginPath(); ctx.arc(0, hy - 2, 8, Math.PI, 0); ctx.fill();
      ctx.fillRect(dir > 0 ? 2 : -11, hy - 3, 9, 2.2); break;
    case 'beanie':
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, hy - 2, 8.4, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#f4f1ea'; ctx.fillRect(-8.4, hy - 3, 16.8, 2.4); ellipse(ctx, 0, hy - 11, 2.6, 2.6, '#f4f1ea'); break;
    case 'bow':
      ctx.fillStyle = '#ff5fa2'; ctx.beginPath(); ctx.moveTo(4, hy - 7); ctx.lineTo(9, hy - 10); ctx.lineTo(9, hy - 4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(4, hy - 7); ctx.lineTo(-1, hy - 10); ctx.lineTo(-1, hy - 4); ctx.closePath(); ctx.fill(); break;
    case 'chef':
      ctx.fillStyle = '#fff'; ctx.fillRect(-6, hy - 14, 12, 8); ellipse(ctx, -3, hy - 15, 4, 3, '#fff'); ellipse(ctx, 3, hy - 15, 4, 3, '#fff'); break;
    case 'antenna':
      ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-3, hy - 7); ctx.lineTo(-6, hy - 14); ctx.moveTo(3, hy - 7); ctx.lineTo(6, hy - 14); ctx.stroke();
      ellipse(ctx, -6, hy - 14, 1.8, 1.8, '#c6ff00'); ellipse(ctx, 6, hy - 14, 1.8, 1.8, '#c6ff00'); break;
    case 'helmet':
      ctx.strokeStyle = 'rgba(200,230,255,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, hy, 10, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(200,230,255,0.18)'; ctx.fill(); break;
    case 'bobby':
      ctx.fillStyle = '#1b2438'; ctx.beginPath(); ctx.ellipse(0, hy - 8, 6.5, 8, 0, Math.PI, 0); ctx.fill(); ctx.fillRect(-7.5, hy - 8, 15, 2.5);
      ellipse(ctx, 0, hy - 12, 1.6, 1.6, '#d9c27a'); break;
  }
}

function drawProp(ctx, prop, x, y, t) {
  switch (prop) {
    case 'pizza':
      ctx.fillStyle = '#d9b77c'; ctx.fillRect(x - 8, y - 3, 16, 4); ctx.fillStyle = '#c0392b'; ctx.fillRect(x - 3, y - 3, 6, 1.5); break;
    case 'coffee':
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 2, y - 4, 4, 5); ctx.fillStyle = '#6b4226'; ctx.fillRect(x - 2, y - 4, 4, 1.5);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.quadraticCurveTo(x + 2, y - 9 - Math.sin(t * 3), x, y - 12); ctx.stroke(); break;
    case 'mop':
      ctx.strokeStyle = '#8a5c35'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 2, y + 12); ctx.stroke();
      ctx.fillStyle = '#ddd'; ctx.fillRect(x - 3, y + 11, 9, 3); break;
    case 'clipboard':
      ctx.fillStyle = '#8a5c35'; ctx.fillRect(x - 4, y - 6, 8, 10); ctx.fillStyle = '#fff'; ctx.fillRect(x - 3, y - 5, 6, 8); break;
    case 'package':
      ctx.fillStyle = '#c69c6d'; ctx.fillRect(x - 6, y - 6, 12, 9); ctx.fillStyle = '#8a5c35'; ctx.fillRect(x - 1, y - 6, 2, 9); break;
    case 'ramen':
      ellipse(ctx, x, y - 1, 6, 3, '#c0392b'); ellipse(ctx, x, y - 2, 5, 2, '#f3d38b'); ctx.strokeStyle = '#8a5c35'; ctx.beginPath(); ctx.moveTo(x - 2, y - 2); ctx.lineTo(x + 5, y - 9); ctx.stroke(); break;
    case 'laptop':
      ctx.fillStyle = '#9aa4b1'; ctx.fillRect(x - 6, y - 2, 12, 2); ctx.fillStyle = '#c5ccd6'; ctx.fillRect(x - 6, y - 9, 12, 7); break;
    case 'flag':
      ctx.strokeStyle = '#555'; ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x, y - 16); ctx.stroke(); ctx.fillStyle = '#e33'; ctx.fillRect(x, y - 16, 8, 5); break;
    case 'umbrella':
      ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y - 22); ctx.stroke();
      ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(x, y - 22, 12, Math.PI, 0); ctx.fill(); break;
  }
}

// ---------------------------------------------------------------- non-human visitors
export function drawCat(ctx, sx, sy, o = {}) {
  const t = o.t || 0, dir = o.facing === 'S' || o.facing === 'W' ? -1 : 1;
  const c = o.color || '#f0a04b';
  ctx.save(); ctx.translate(sx, sy); ctx.scale(dir, 1);
  ellipse(ctx, 0, 0, 9, 3, 'rgba(0,0,0,0.2)');
  const sit = o.pose === 'sit' || o.pose === 'nap';
  const step = o.pose === 'walk' ? Math.sin(o.phase || 0) * 1.5 : 0;
  ctx.fillStyle = c;
  if (!sit) { ctx.fillRect(-6, -5 + step, 2, 5); ctx.fillRect(4, -5 - step, 2, 5); }
  ellipse(ctx, 0, sit ? -5 : -7, sit ? 7 : 9, sit ? 6 : 4.5, c);
  ctx.strokeStyle = c; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-8, sit ? -3 : -8); ctx.quadraticCurveTo(-14, -14 + Math.sin(t * 3) * 3, -10, -18); ctx.stroke();
  const hx = sit ? 4 : 8, hy = sit ? -13 : -11;
  ellipse(ctx, hx, hy, 5, 4.5, c);
  ctx.beginPath(); ctx.moveTo(hx - 4, hy - 2); ctx.lineTo(hx - 3, hy - 8); ctx.lineTo(hx, hy - 4); ctx.moveTo(hx + 1, hy - 4); ctx.lineTo(hx + 4, hy - 8); ctx.lineTo(hx + 4.5, hy - 2); ctx.fill();
  ctx.fillStyle = '#222';
  if (o.pose === 'nap') { ctx.fillRect(hx - 2.5, hy, 2, 0.8); ctx.fillRect(hx + 1, hy, 2, 0.8); }
  else { ctx.fillRect(hx - 2, hy - 1, 1.3, 2); ctx.fillRect(hx + 1.5, hy - 1, 1.3, 2); }
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(-3, (sit ? -9 : -10), 2, 4); ctx.fillRect(1, (sit ? -9 : -10), 2, 4);
  ctx.restore();
}

export function drawDuck(ctx, sx, sy, o = {}) {
  const t = o.t || 0, dir = o.facing === 'S' || o.facing === 'W' ? -1 : 1;
  const waddle = o.pose === 'walk' ? Math.sin(o.phase || 0) * 0.12 : 0;
  ctx.save(); ctx.translate(sx, sy); ctx.scale(dir, 1); ctx.rotate(waddle);
  ellipse(ctx, 0, 0, 12, 4, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = '#f39c12'; ctx.fillRect(-5, -4, 3, 4); ctx.fillRect(2, -4, 3, 4);
  ellipse(ctx, 0, -14, 13, 10, '#ffd43b');
  ellipse(ctx, -4, -14, 6, 5, '#f5c518');
  ellipse(ctx, 5, -30, 8, 8, '#ffd43b');
  ctx.fillStyle = '#f08c00'; ctx.beginPath(); ctx.moveTo(11, -31); ctx.lineTo(19, -29); ctx.lineTo(11, -26); ctx.fill();
  ctx.fillStyle = '#222'; ctx.fillRect(7, -33, 2, 2.5);
  // tiny tie: it's a consultant
  ctx.fillStyle = '#2b4c9b'; ctx.beginPath(); ctx.moveTo(6, -22); ctx.lineTo(9, -22); ctx.lineTo(8, -14); ctx.lineTo(7, -14); ctx.fill();
  ctx.restore();
}

export function drawRoomba(ctx, sx, sy, o = {}) {
  const t = o.t || 0;
  ellipse(ctx, sx, sy, 11, 5.5, 'rgba(0,0,0,0.25)');
  ellipse(ctx, sx, sy - 3, 11, 5.5, '#2b2f38');
  ellipse(ctx, sx, sy - 4.5, 9, 4.5, '#3d4350');
  ellipse(ctx, sx + 3, sy - 5, 1.6, 1, Math.sin(t * 4) > 0 ? '#38f27a' : '#1b3324');
}

export function drawYeti(ctx, sx, sy, o = {}) {
  drawPerson(ctx, sx, sy, { skin: '#cfe3f0', hair: '#f4f8fc', style: 'curly', shirt: '#f4f8fc', pants: '#e6eef5', acc: 'none' }, { ...o, scale: 1.35 });
}
