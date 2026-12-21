// Themes: palette for the office + a painted world behind it + weather.
import { rng } from './iso.js';

const lerp = (a, b, t) => a + (b - a) * t;

function sky(ctx, w, h, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
function glowCircle(ctx, x, y, r, inner, outer) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
function ridge(ctx, w, baseY, amp, seed, color, jag = 0.5, step = 40) {
  const r = rng(seed);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(-50, baseY + 400);
  let y = baseY;
  for (let x = -50; x <= w + 60; x += step) {
    y = baseY - amp * (0.3 + r() * 0.7) * (r() < jag ? 1 : 0.55);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w + 60, baseY + 400); ctx.closePath(); ctx.fill();
}
function peaks(ctx, list, color, snow) {
  for (const [x, base, hw, ht] of list) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x - hw, base); ctx.lineTo(x, base - ht); ctx.lineTo(x + hw, base); ctx.closePath(); ctx.fill();
    if (snow) {
      ctx.fillStyle = snow;
      ctx.beginPath(); ctx.moveTo(x, base - ht);
      ctx.lineTo(x - hw * 0.3, base - ht * 0.68); ctx.lineTo(x - hw * 0.12, base - ht * 0.74);
      ctx.lineTo(x + hw * 0.05, base - ht * 0.64); ctx.lineTo(x + hw * 0.18, base - ht * 0.72);
      ctx.lineTo(x + hw * 0.3, base - ht * 0.68); ctx.closePath(); ctx.fill();
    }
  }
}
function skyline(ctx, w, baseY, seed, o) {
  const r = rng(seed);
  let x = -20;
  while (x < w + 40) {
    const bw = o.minW + r() * (o.maxW - o.minW);
    const bh = o.minH + r() * (o.maxH - o.minH);
    ctx.fillStyle = o.color;
    ctx.fillRect(x, baseY - bh, bw, bh + 300);
    if (r() < (o.antenna || 0)) ctx.fillRect(x + bw / 2 - 1, baseY - bh - 18, 2, 18);
    if (o.windows) {
      for (let wy = baseY - bh + 8; wy < baseY - 6; wy += 9) {
        for (let wx = x + 5; wx < x + bw - 6; wx += 8) {
          if (r() < o.windows.rate) { ctx.fillStyle = o.windows.colors[(r() * o.windows.colors.length) | 0]; ctx.fillRect(wx, wy, 4, 5); }
        }
      }
    }
    if (o.neon && r() < o.neon.rate && bw > 26) {
      const c = o.neon.colors[(r() * o.neon.colors.length) | 0];
      const txt = o.neon.words[(r() * o.neon.words.length) | 0];
      ctx.save();
      ctx.shadowColor = c; ctx.shadowBlur = 12; ctx.fillStyle = c;
      ctx.font = 'bold 12px "Hiragino Sans", "Noto Sans JP", sans-serif';
      ctx.textAlign = 'center';
      const vertical = r() < 0.5;
      if (vertical) { [...txt].forEach((ch, i) => ctx.fillText(ch, x + bw / 2, baseY - bh + 18 + i * 14)); }
      else ctx.fillText(txt, x + bw / 2, baseY - bh + 16);
      ctx.restore();
    }
    x += bw + (o.gap || 0) + r() * 6;
  }
}
function trees(ctx, w, baseY, seed, color, size = 30, density = 14) {
  const r = rng(seed);
  ctx.fillStyle = color;
  for (let x = -20; x < w + 20; x += density + r() * density) {
    const s = size * (0.6 + r() * 0.7);
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const yy = baseY - k * s * 0.32;
      ctx.moveTo(x - s * (0.38 - k * 0.08), yy); ctx.lineTo(x, yy - s * 0.55); ctx.lineTo(x + s * (0.38 - k * 0.08), yy);
    }
    ctx.fill();
    ctx.fillRect(x - 1.5, baseY, 3, 6);
  }
}
function palm(ctx, x, y, h, color, lean = 0.2) {
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + h * lean, y - h * 0.6, x + h * lean * 1.4, y - h); ctx.stroke();
  const tx = x + h * lean * 1.4, ty = y - h;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.55;
    ctx.beginPath(); ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * h * 0.35, ty + Math.sin(a) * h * 0.2 - 10, tx + Math.cos(a) * h * 0.5, ty + Math.sin(a) * h * 0.2 + 18);
    ctx.lineWidth = 4; ctx.stroke();
  }
}
function clouds(ctx, w, h, t, seed, color, count = 6, speed = 6) {
  const r = rng(seed);
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const y = h * (0.06 + r() * 0.3), s = 30 + r() * 50;
    const x = ((r() * (w + 400) + t * speed * (0.5 + r())) % (w + 400)) - 200;
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(x + k * s * 0.5, y + (k % 2 ? -s * 0.15 : 0), s * 0.55, s * 0.32, 0, 0, Math.PI * 2); ctx.fill(); }
  }
}
function stars(ctx, w, h, t, seed, n = 160, maxY = 0.7) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h * maxY, s = r() * 1.6 + 0.3, tw = 0.5 + 0.5 * Math.sin(t * (1 + r() * 2) + i);
    ctx.fillStyle = `rgba(255,255,255,${0.25 + tw * 0.65})`;
    ctx.fillRect(x, y, s, s);
  }
}

export const THEMES = {
  hq: {
    name: 'HQ Daylight', emoji: '🏙️', blurb: 'Bright downtown loft. Classic.',
    floor: { main: ['#e9e4da', '#e2dccf'], review: ['#dfe6ef', '#d5dee9'], lounge: ['#e8d9c4', '#e1d0b7'], rec: ['#dfe9dc', '#d4e2d0'], bar: ['#ead8cf', '#e3ccc1'] },
    wall: '#f3f1ec', frame: '#8a929e', glass: 'rgba(190,225,255,0.28)', partition: 'rgba(210,230,250,0.45)', slab: '#b9b2a6',
    wood: '#b07d4f', wood2: '#8a5c35', metal: '#9aa4b1', fabric: '#4f7fbf', fabric2: '#e0794f', accent: '#ff7a59', plant: '#3f9a54', rug: '#c96f5c',
    labels: 'rgba(60,60,70,0.35)', particles: null,
    bg(ctx, w, h, t) {
      sky(ctx, w, h, [[0, '#7ab8f5'], [0.55, '#cde6fb'], [1, '#eef6ff']]);
      glowCircle(ctx, w * 0.82, h * 0.16, 90, 'rgba(255,250,220,0.95)', 'rgba(255,250,220,0)');
      clouds(ctx, w, h, t, 7, 'rgba(255,255,255,0.85)', 7, 5);
      skyline(ctx, w, h * 0.78, 11, { color: '#a9bfd6', minW: 30, maxW: 80, minH: 60, maxH: 200, gap: 4, antenna: 0.3 });
      skyline(ctx, w, h * 0.86, 12, { color: '#8aa3bf', minW: 40, maxW: 90, minH: 40, maxH: 140, gap: 2, windows: { rate: 0.35, colors: ['#c6d8ea', '#b5cbe0'] } });
      ctx.fillStyle = '#7f95ad'; ctx.fillRect(0, h * 0.86, w, h);
    },
  },
  tokyo: {
    name: 'Tokyo Night', emoji: '🗼', blurb: 'Neon skyline, Fuji in the distance, sakura on the breeze.',
    floor: { main: ['#2b2540', '#262038'], review: ['#232b44', '#1f263d'], lounge: ['#3a2638', '#332032'], rec: ['#22303a', '#1e2a33'], bar: ['#3b2a2a', '#342424'] },
    wall: '#1d1830', frame: '#ff3d8b', glass: 'rgba(120,80,255,0.16)', partition: 'rgba(255,90,170,0.22)', slab: '#120f20',
    wood: '#6b4a3a', wood2: '#4a3128', metal: '#5c6378', fabric: '#d94f8a', fabric2: '#3fc4d9', accent: '#ff3d8b', plant: '#3bb87a', rug: '#7a3cff',
    labels: 'rgba(255,120,200,0.45)', night: true, particles: 'sakura',
    bg(ctx, w, h, t) {
      sky(ctx, w, h, [[0, '#090418'], [0.45, '#24094a'], [0.75, '#6a1b5d'], [1, '#ff4f7f']]);
      stars(ctx, w, h, t, 3, 90, 0.4);
      glowCircle(ctx, w * 0.18, h * 0.16, 36, 'rgba(255,240,230,1)', 'rgba(255,200,220,0)');
      // Mt. Fuji
      ctx.fillStyle = '#3a1f55';
      ctx.beginPath(); ctx.moveTo(w * 0.42, h * 0.74); ctx.lineTo(w * 0.6, h * 0.36); ctx.lineTo(w * 0.66, h * 0.36); ctx.lineTo(w * 0.86, h * 0.74); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#efe6f7';
      ctx.beginPath(); ctx.moveTo(w * 0.6, h * 0.36); ctx.lineTo(w * 0.66, h * 0.36); ctx.lineTo(w * 0.7, h * 0.44);
      ctx.lineTo(w * 0.665, h * 0.42); ctx.lineTo(w * 0.64, h * 0.455); ctx.lineTo(w * 0.615, h * 0.42); ctx.lineTo(w * 0.565, h * 0.445); ctx.closePath(); ctx.fill();
      skyline(ctx, w, h * 0.8, 21, { color: '#1d0f33', minW: 24, maxW: 60, minH: 80, maxH: 230, gap: 3, antenna: 0.5, windows: { rate: 0.22, colors: ['#ffd36e', '#7ef3ff', '#ff7ac6'] } });
      // tower
      const tx = w * 0.3, ty = h * 0.8;
      ctx.strokeStyle = '#ff4a3d'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(tx - 30, ty); ctx.lineTo(tx, ty - 250); ctx.lineTo(tx + 30, ty); ctx.stroke();
      for (let i = 1; i < 8; i++) { const yy = ty - i * 30, hw = 30 * (1 - i * 30 / 250); ctx.strokeStyle = i % 2 ? '#fff3f0' : '#ff4a3d'; ctx.beginPath(); ctx.moveTo(tx - hw, yy); ctx.lineTo(tx + hw, yy); ctx.stroke(); }
      ctx.fillStyle = '#ff4a3d'; ctx.fillRect(tx - 10, ty - 160, 20, 8);
      if (Math.sin(t * 3) > 0) glowCircle(ctx, tx, ty - 252, 8, 'rgba(255,60,60,1)', 'rgba(255,60,60,0)');
      skyline(ctx, w, h * 0.9, 22, { color: '#120822', minW: 30, maxW: 70, minH: 40, maxH: 150, gap: 2, windows: { rate: 0.3, colors: ['#ffcf5a', '#6ff', '#ff5fb3', '#fff'] }, neon: { rate: 0.55, colors: ['#ff3d8b', '#3df2ff', '#ffe23d', '#9b5bff'], words: ['東京', 'ラーメン', 'カラオケ', '寿司', 'コード', '居酒屋', 'GIT'] } });
      ctx.fillStyle = '#0c0616'; ctx.fillRect(0, h * 0.9, w, h);
    },
  },
  alps: {
    name: 'Swiss Alps', emoji: '🏔️', blurb: 'Timber chalet above the clouds. Fresh snow, hot cocoa.',
    floor: { main: ['#caa27a', '#c29871'], review: ['#c9b39a', '#bfa98f'], lounge: ['#b98c62', '#b0835a'], rec: ['#c7a785', '#be9d7b'], bar: ['#a87c55', '#9f734d'] },
    wall: '#8b5e3c', frame: '#6a4228', glass: 'rgba(220,240,255,0.25)', partition: 'rgba(255,250,240,0.35)', slab: '#5d4030',
    wood: '#9c6a42', wood2: '#6e4529', metal: '#a5adb6', fabric: '#c0392b', fabric2: '#f2efe6', accent: '#d62828', plant: '#2f6e3f', rug: '#b3262d',
    labels: 'rgba(80,40,20,0.35)', particles: 'snow',
    bg(ctx, w, h, t) {
      sky(ctx, w, h, [[0, '#4c9be8'], [0.5, '#a9d3f5'], [1, '#eef7ff']]);
      glowCircle(ctx, w * 0.2, h * 0.14, 70, 'rgba(255,255,240,0.95)', 'rgba(255,255,240,0)');
      peaks(ctx, [[w * 0.12, h * 0.7, 230, 300], [w * 0.45, h * 0.7, 260, 270], [w * 0.88, h * 0.7, 260, 320]], '#9db4cc', '#f4f8fc');
      peaks(ctx, [[w * 0.68, h * 0.75, 170, 430]], '#7d93ab', '#ffffff'); // the pointy one
      peaks(ctx, [[w * 0.3, h * 0.78, 220, 230], [w * 1.0, h * 0.8, 200, 200]], '#6f86a0', '#f8fbff');
      clouds(ctx, w, h, t, 5, 'rgba(255,255,255,0.7)', 5, 3);
      ridge(ctx, w, h * 0.82, 30, 8, '#e7f0f7', 0.4, 60);
      trees(ctx, w, h * 0.85, 9, '#1f4d34', 46, 16);
      // chalet
      const cx = w * 0.12, cy = h * 0.86;
      ctx.fillStyle = '#6e4529'; ctx.fillRect(cx - 34, cy - 30, 68, 30);
      ctx.fillStyle = '#f4f8fc'; ctx.beginPath(); ctx.moveTo(cx - 46, cy - 28); ctx.lineTo(cx, cy - 62); ctx.lineTo(cx + 46, cy - 28); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd56b'; ctx.fillRect(cx - 20, cy - 22, 10, 10); ctx.fillRect(cx + 10, cy - 22, 10, 10);
      ctx.fillStyle = '#f3f7fb'; ctx.fillRect(0, h * 0.88, w, h);
      trees(ctx, w, h * 0.95, 19, '#173c28', 70, 40);
    },
  },
  tropical: {
    name: 'Tropical Sunset', emoji: '🌴', blurb: 'Beachfront office. Waves, palms, golden hour forever.',
    floor: { main: ['#f1e3cb', '#eadabe'], review: ['#dcecef', '#d1e4e8'], lounge: ['#f3d9c3', '#edcfb6'], rec: ['#e3f0de', '#d9e9d3'], bar: ['#f5d6c6', '#efcbb8'] },
    wall: '#fff6ea', frame: '#d8a35d', glass: 'rgba(255,200,150,0.2)', partition: 'rgba(255,240,220,0.4)', slab: '#c8a679',
    wood: '#c58a4a', wood2: '#94612f', metal: '#b0b8bf', fabric: '#21a6a6', fabric2: '#ff8a5b', accent: '#ff6b6b', plant: '#2f9e5b', rug: '#2bb3b1',
    labels: 'rgba(120,70,30,0.35)', particles: null,
    bg(ctx, w, h, t) {
      sky(ctx, w, h, [[0, '#4b2a72'], [0.35, '#d9577b'], [0.62, '#ff9a5c'], [0.72, '#ffd28a']]);
      const sx = w * 0.62, sy = h * 0.66;
      glowCircle(ctx, sx, sy, 160, 'rgba(255,220,140,0.6)', 'rgba(255,160,100,0)');
      ctx.fillStyle = '#ffe28a'; ctx.beginPath(); ctx.arc(sx, sy, 58, Math.PI, 0); ctx.fill();
      clouds(ctx, w, h, t, 4, 'rgba(255,190,190,0.45)', 5, 3);
      const sea = ctx.createLinearGradient(0, sy, 0, h);
      sea.addColorStop(0, '#2b7fa6'); sea.addColorStop(1, '#14415e');
      ctx.fillStyle = sea; ctx.fillRect(0, sy, w, h - sy);
      ctx.fillStyle = 'rgba(255,225,150,0.7)';
      for (let i = 0; i < 18; i++) { const yy = sy + 6 + i * 7, ww = 90 - i * 3 + Math.sin(t * 2 + i) * 12; ctx.fillRect(sx - ww / 2 + Math.sin(t + i) * 6, yy, ww, 2); }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
      for (let r = 0; r < 6; r++) {
        ctx.beginPath(); const yy = sy + 30 + r * 26;
        for (let x = 0; x <= w; x += 20) ctx.lineTo(x, yy + Math.sin(x * 0.03 + t * 1.5 + r) * 3);
        ctx.stroke();
      }
      ctx.fillStyle = '#e9c48c'; ctx.beginPath(); ctx.moveTo(0, h * 0.9); ctx.quadraticCurveTo(w * 0.5, h * 0.84, w, h * 0.92); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
      palm(ctx, w * 0.06, h * 0.95, 220, '#2a1838', 0.25);
      palm(ctx, w * 0.12, h * 0.97, 160, '#2a1838', -0.1);
      palm(ctx, w * 0.93, h * 0.96, 240, '#2a1838', -0.25);
    },
  },
  space: {
    name: 'Orbital Station', emoji: '🪐', blurb: 'Zero-g standups, Earth out the window.',
    floor: { main: ['#3a4150', '#353b49'], review: ['#33404f', '#2f3a48'], lounge: ['#3d3a4f', '#373448'], rec: ['#344548', '#2f3f42'], bar: ['#43394a', '#3c3343'] },
    wall: '#262b36', frame: '#7cd2ff', glass: 'rgba(120,200,255,0.12)', partition: 'rgba(124,210,255,0.22)', slab: '#1a1e27',
    wood: '#6c7486', wood2: '#4d5466', metal: '#a8b3c7', fabric: '#4a6cf7', fabric2: '#f7b84a', accent: '#7cd2ff', plant: '#45c48a', rug: '#4a4f9e',
    labels: 'rgba(124,210,255,0.4)', night: true, particles: 'stars',
    bg(ctx, w, h, t) {
      sky(ctx, w, h, [[0, '#02010a'], [0.6, '#0b0a24'], [1, '#1b1040']]);
      stars(ctx, w, h, t, 13, 260, 1);
      glowCircle(ctx, w * 0.75, h * 0.3, 160, 'rgba(120,80,255,0.25)', 'rgba(60,30,140,0)');
      // ringed planet
      const px = w * 0.78, py = h * 0.28;
      ctx.fillStyle = '#d98f5c'; ctx.beginPath(); ctx.arc(px, py, 54, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(120,60,30,0.35)'; ctx.fillRect(px - 54, py - 8, 108, 10);
      ctx.strokeStyle = 'rgba(240,210,170,0.8)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(px, py, 96, 22, -0.3, 0, Math.PI * 2); ctx.stroke();
      // earth
      const ex = w * 0.2, ey = h * 1.15, er = h * 0.55;
      glowCircle(ctx, ex, ey, er + 30, 'rgba(120,190,255,0.5)', 'rgba(120,190,255,0)');
      ctx.fillStyle = '#1f5fbf'; ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.clip();
      const r = rng(4); ctx.fillStyle = '#3f9f58';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(ex - er + r() * er * 2 + t * 2 % 40, ey - er + r() * er * 0.8, 40 + r() * 70, 20 + r() * 40, r() * 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(ex - er + ((r() * er * 2 + t * 6) % (er * 2)), ey - er + r() * er * 0.9, 50 + r() * 40, 8 + r() * 10, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      // shooting star
      const k = (t * 0.25) % 6;
      if (k < 1) { const x0 = w * 0.1 + k * w * 0.5, y0 = h * 0.1 + k * h * 0.25; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 - 60, y0 - 30); ctx.stroke(); }
    },
  },
  london: {
    name: 'Rainy London', emoji: '☔', blurb: 'Cosy rainy afternoon by the river. Put the kettle on.',
    floor: { main: ['#d9d3c8', '#d1cabe'], review: ['#cfd4da', '#c6ccd3'], lounge: ['#c9b9a3', '#c1b09a'], rec: ['#cdd3c4', '#c4cbba'], bar: ['#b99e8a', '#b09581'] },
    wall: '#4a3f3a', frame: '#2f3b45', glass: 'rgba(170,190,210,0.25)', partition: 'rgba(200,210,220,0.35)', slab: '#4b4b52',
    wood: '#7a4e32', wood2: '#56331f', metal: '#8c949e', fabric: '#2f5d50', fabric2: '#a8323e', accent: '#c8102e', plant: '#3d7a4f', rug: '#8c2f39',
    labels: 'rgba(40,40,50,0.35)', particles: 'rain',
    bg(ctx, w, h, t) {
      sky(ctx, w, h, [[0, '#5d6a78'], [0.6, '#9aa5b1'], [1, '#c4ccd4']]);
      clouds(ctx, w, h, t, 2, 'rgba(90,100,112,0.55)', 9, 4);
      skyline(ctx, w, h * 0.8, 31, { color: '#77818d', minW: 30, maxW: 70, minH: 50, maxH: 130, gap: 3, windows: { rate: 0.15, colors: ['#f0d58c'] } });
      // clock tower
      const cx = w * 0.7, cy = h * 0.8;
      ctx.fillStyle = '#5a5f66'; ctx.fillRect(cx - 18, cy - 260, 36, 260);
      ctx.beginPath(); ctx.moveTo(cx - 20, cy - 260); ctx.lineTo(cx, cy - 320); ctx.lineTo(cx + 20, cy - 260); ctx.fill();
      ctx.fillStyle = '#f2e6c4'; ctx.beginPath(); ctx.arc(cx, cy - 225, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy - 225);
      ctx.lineTo(cx + Math.cos(t / 10) * 8, cy - 225 + Math.sin(t / 10) * 8); ctx.moveTo(cx, cy - 225); ctx.lineTo(cx + Math.cos(t / 120) * 5, cy - 225 + Math.sin(t / 120) * 5); ctx.stroke();
      // wheel
      ctx.strokeStyle = '#6c737c'; ctx.lineWidth = 2;
      const wx = w * 0.22, wy = h * 0.6;
      ctx.beginPath(); ctx.arc(wx, wy, 90, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + t * 0.02; ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + Math.cos(a) * 90, wy + Math.sin(a) * 90); ctx.stroke(); ctx.fillStyle = '#d0d5da'; ctx.fillRect(wx + Math.cos(a) * 90 - 3, wy + Math.sin(a) * 90 - 3, 6, 6); }
      ctx.beginPath(); ctx.moveTo(wx - 40, h * 0.86); ctx.lineTo(wx, wy); ctx.lineTo(wx + 40, h * 0.86); ctx.stroke();
      ctx.fillStyle = '#56616d'; ctx.fillRect(0, h * 0.84, w, h);
      ctx.fillStyle = 'rgba(180,195,210,0.25)'; for (let i = 0; i < 5; i++) ctx.fillRect(0, h * 0.86 + i * 10 + Math.sin(t + i) * 2, w, 2);
    },
  },
};
export const THEME_ORDER = ['hq', 'tokyo', 'alps', 'tropical', 'space', 'london'];

// ---------------------------------------------------------------- weather particles (screen space)
export class Weather {
  constructor() { this.parts = []; this.kind = null; }
  set(kind, w, h) {
    this.kind = kind; this.parts = [];
    const n = { sakura: 55, snow: 140, rain: 220, stars: 0 }[kind] || 0;
    for (let i = 0; i < n; i++) this.parts.push(this.spawn(w, h, true));
  }
  spawn(w, h, anywhere) {
    const r = Math.random;
    return { x: r() * w, y: anywhere ? r() * h : -20, s: 0.5 + r(), a: r() * Math.PI * 2, v: 0.6 + r() * 0.8 };
  }
  step(ctx, w, h, dt) {
    if (!this.kind || !this.parts.length) return;
    for (const p of this.parts) {
      if (this.kind === 'snow') { p.y += 30 * p.v * dt; p.x += Math.sin(p.a += dt) * 12 * dt; }
      else if (this.kind === 'sakura') { p.y += 26 * p.v * dt; p.x += (18 + Math.sin(p.a += dt * 1.6) * 20) * dt; }
      else if (this.kind === 'rain') { p.y += 620 * p.v * dt; p.x -= 90 * dt; }
      if (p.y > h + 20 || p.x > w + 30 || p.x < -30) Object.assign(p, this.spawn(w, h, false), { x: Math.random() * (w + 100) });
    }
    ctx.save();
    if (this.kind === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const p of this.parts) { ctx.beginPath(); ctx.arc(p.x, p.y, 1.2 + p.s * 1.6, 0, 6.3); ctx.fill(); }
    } else if (this.kind === 'sakura') {
      for (const p of this.parts) {
        ctx.fillStyle = p.s > 1 ? 'rgba(255,183,213,0.95)' : 'rgba(255,214,231,0.9)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 3.5 * p.s, 2 * p.s, p.a, 0, 6.3); ctx.fill();
      }
    } else if (this.kind === 'rain') {
      ctx.strokeStyle = 'rgba(200,215,235,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const p of this.parts) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 3, p.y - 12 * p.s); }
      ctx.stroke();
    }
    ctx.restore();
  }
}

export { lerp };
