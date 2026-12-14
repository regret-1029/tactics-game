// Emberfall Banner — all canvas drawing. One scene function reads the battle
// state plus a ui object from main.js (selection, overlays, buttons, floats).
// Layout is fixed at 1280x800 so screenshots and hit-testing agree exactly.

import { COLS, ROWS, CLASSES, RULES } from './data.js';
import { key, glyphAt, litTiles, turnOrder, scoreBreakdown } from './engine.js';

export const VIEW = { w: 1280, h: 800 };
export const BOARD = { x: 28, y: 118, tile: 66 };
BOARD.w = COLS * BOARD.tile;
BOARD.h = ROWS * BOARD.tile;
export const PANEL = { x: 836, w: 416 };
export const tileCenter = (x, y) => ({
  px: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
  py: BOARD.y + y * BOARD.tile + BOARD.tile / 2,
});
export const pixelToTile = (px, py) => {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
};

const INK = '#f3e9d2';
const DIM = '#b8a888';
const GOLD = '#ffb347';
const EMBER = '#ff8c42';
const ASH = '#9fb4d8';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panelBox(ctx, x, y, w, h, fill) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill || 'rgba(24,18,38,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || '600') + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.fillStyle = color || INK;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function drawButton(ctx, b, time) {
  const pulse = b.primary ? 0.5 + 0.5 * Math.sin(time * 3.2) : 0;
  rr(ctx, b.x, b.y, b.w, b.h, 9);
  if (!b.enabled) ctx.fillStyle = 'rgba(60,54,78,0.85)';
  else if (b.primary) ctx.fillStyle = 'rgba(' + (196 + pulse * 30) + ',96,32,0.97)';
  else if (b.armed) ctx.fillStyle = 'rgba(150,84,20,0.97)';
  else ctx.fillStyle = 'rgba(52,42,78,0.95)';
  ctx.fill();
  ctx.strokeStyle = b.enabled ? 'rgba(255,196,110,0.8)' : 'rgba(140,130,160,0.4)';
  ctx.lineWidth = b.primary ? 2.5 : 1.5;
  ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.font || 19,
    b.enabled ? '#fff6e0' : '#8d84a5', 'center', '700');
}

// ---- terrain -------------------------------------------------------------
// Deterministic per-tile decoration hash (no rng state to disturb).
const hash = (x, y, n) => {
  let h = (x * 374761393 + y * 668265263 + n * 974634211) >>> 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
};

function drawTile(ctx, state, x, y, time) {
  const px = BOARD.x + x * BOARD.tile;
  const py = BOARD.y + y * BOARD.tile;
  const t = BOARD.tile;
  const g = glyphAt(state, x, y);
  const checker = (x + y) % 2 === 0;
  const base = {
    '.': checker ? '#45405f' : '#3e3956',
    'r': checker ? '#55465e' : '#4e4258',
    'F': checker ? '#2e4436' : '#2a3e32',
    'H': checker ? '#5c4f42' : '#55483c',
    '~': '#274b6e',
    'B': '#6b4e33',
    'S': '#54402a',
    '#': '#2c2740',
  }[g];
  ctx.fillStyle = base;
  ctx.fillRect(px, py, t, t);
  // soft top-light so the flat grid reads with a little depth
  const grad = ctx.createLinearGradient(px, py, px, py + t);
  grad.addColorStop(0, 'rgba(255,220,180,0.07)');
  grad.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, t, t);
  ctx.strokeStyle = 'rgba(12,8,24,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);

  if (g === '.') { // ash drifts + ember specks
    ctx.fillStyle = 'rgba(200,190,215,0.10)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(px + 10 + hash(x, y, i) * 46, py + 12 + hash(y, x, i) * 42,
        7 + hash(x, y, i + 9) * 8, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (g === 'r') {
    ctx.strokeStyle = 'rgba(255,210,160,0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px, py + t / 2); ctx.lineTo(px + t, py + t / 2); ctx.stroke();
  } else if (g === 'F') {
    drawPine(ctx, px + 20, py + 46, 30);
    drawPine(ctx, px + 44, py + 50, 38);
    drawPine(ctx, px + 33, py + 30, 24);
  } else if (g === 'H') {
    ctx.strokeStyle = 'rgba(255,225,180,0.5)';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 2; i++) {
      const yy = py + 24 + i * 16;
      ctx.beginPath();
      ctx.moveTo(px + 16, yy + 8); ctx.lineTo(px + t / 2, yy - 6); ctx.lineTo(px + t - 16, yy + 8);
      ctx.stroke();
    }
    text(ctx, '+RNG', px + t - 4, py + 10, 11, 'rgba(255,225,180,0.75)', 'right', '700');
  } else if (g === '~') {
    ctx.strokeStyle = 'rgba(170,220,255,0.55)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const yy = py + 16 + i * 17;
      const off = Math.sin(time * 1.6 + x + i * 2) * 4;
      ctx.beginPath();
      ctx.moveTo(px + 8 + off, yy);
      ctx.quadraticCurveTo(px + t / 2, yy - 6, px + t - 8 + off, yy);
      ctx.stroke();
    }
  } else if (g === 'B') {
    ctx.fillStyle = '#7d5c3a';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 3, py + 6 + i * 15, t - 6, 11);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 3, py + 15 + i * 15, t - 6, 2);
    ctx.fillStyle = '#54391f';
    ctx.fillRect(px, py + 2, t, 5); ctx.fillRect(px, py + t - 7, t, 5);
  } else if (g === 'S') {
    drawShrine(ctx, px, py, t, time);
  } else if (g === '#') {
    ctx.fillStyle = '#3d3658';
    ctx.fillRect(px + 8, py + 10, t - 16, t - 14);
    ctx.fillStyle = '#4c4470';
    ctx.fillRect(px + 8, py + 10, t - 16, 8);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.strokeRect(px + 8.5, py + 10.5, t - 17, t - 15);
  }
}

function drawPine(ctx, cx, baseY, h) {
  ctx.fillStyle = '#4a3320';
  ctx.fillRect(cx - 2, baseY - 6, 4, 7);
  for (let i = 0; i < 3; i++) {
    const w = h * (0.62 - i * 0.15);
    const yy = baseY - 4 - i * (h * 0.26);
    ctx.fillStyle = ['#1d3a2a', '#24503a', '#2c6247'][i];
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, yy);
    ctx.lineTo(cx, yy - h * 0.42);
    ctx.lineTo(cx + w / 2, yy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,150,70,0.85)'; // ember-lit tip
  ctx.beginPath(); ctx.arc(cx, baseY - 4 - h * 0.94, 2.2, 0, Math.PI * 2); ctx.fill();
}

function drawShrine(ctx, px, py, t, time) {
  const cx = px + t / 2;
  const glow = ctx.createRadialGradient(cx, py + 34, 2, cx, py + 34, 34);
  glow.addColorStop(0, 'rgba(255,190,90,' + (0.5 + 0.12 * Math.sin(time * 2.4)) + ')');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px, py, t, t);
  ctx.fillStyle = '#8a2f22'; // vermilion gate
  ctx.fillRect(px + 10, py + 12, 7, 44);
  ctx.fillRect(px + t - 17, py + 12, 7, 44);
  ctx.fillRect(px + 4, py + 6, t - 8, 8);
  ctx.fillRect(px + 12, py + 22, t - 24, 6);
  ctx.fillStyle = '#ffd98a'; // hanging lantern
  ctx.beginPath(); ctx.ellipse(cx, py + 38, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'SHRINE', cx, py + t - 6, 11, '#ffd98a', 'center', '700');
}

// ---- units ---------------------------------------------------------------
// Each class has its own silhouette so the board reads at thumbnail size:
// banner flag, lancer spear, archer bow, mage hat+orb, mender cross;
// hooded wraith, bulky husk, long-neck spitter, crowned herald.
const BODY = {
  banner: '#c94f2a', lancer: '#d97b2f', archer: '#3f7d4e', mage: '#7a4fa3',
  mender: '#e8e0cc', wraith: '#5a6d94', husk: '#46506e', spitter: '#6d7fa8',
  herald: '#33406e',
};

export function drawUnitFigure(ctx, unit, cx, cy, scale, time, opts) {
  const s = scale || 1;
  const o = opts || {};
  const bob = o.still ? 0 : Math.sin(time * 2.2 + unit.id * 1.7) * 1.6;
  const y = cy + bob;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(s, s);
  if (o.dim) ctx.globalAlpha = 0.55;
  // ground shadow + side ring
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 22, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.side === 'ember' ? 'rgba(255,160,70,0.95)' : 'rgba(150,180,240,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(0, 22, 17, 5.5, 0, 0, Math.PI * 2); ctx.stroke();

  const body = BODY[unit.cls];
  const cloak = (w, h, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 21);
    ctx.quadraticCurveTo(-w / 2 - 2, -h * 0.4, 0, -h);
    ctx.quadraticCurveTo(w / 2 + 2, -h * 0.4, w / 2, 21);
    ctx.quadraticCurveTo(0, 15, -w / 2, 21);
    ctx.closePath(); ctx.fill();
  };
  const head = (r, skin) => {
    ctx.fillStyle = skin || '#f0c8a0';
    ctx.beginPath(); ctx.arc(0, -13, r, 0, Math.PI * 2); ctx.fill();
  };

  if (unit.cls === 'banner') {
    cloak(30, 12, body);
    head(8);
    ctx.fillStyle = '#5a3421'; ctx.fillRect(-8, -22, 16, 6); // hair band
    ctx.strokeStyle = '#3a2415'; ctx.lineWidth = 3.4; // banner pole
    ctx.beginPath(); ctx.moveTo(13, 20); ctx.lineTo(13, -34); ctx.stroke();
    const wave = Math.sin(time * 3.4) * 3;
    ctx.fillStyle = '#e8572a'; // the ember banner itself
    ctx.beginPath();
    ctx.moveTo(13, -34);
    ctx.quadraticCurveTo(28, -32 + wave, 34, -26 + wave);
    ctx.quadraticCurveTo(26, -22 + wave, 13, -19);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(21, -27 + wave * 0.6, 3.4, 0, Math.PI * 2); ctx.fill();
    drawLantern(ctx, -15, 6, time, 1.25);
  } else if (unit.cls === 'lancer') {
    cloak(28, 11, body);
    head(8);
    ctx.fillStyle = '#8a8f9e'; // helm
    ctx.beginPath(); ctx.arc(0, -15, 8.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-8.5, -16, 17, 3);
    ctx.strokeStyle = '#d8c9a3'; ctx.lineWidth = 3.2; // long spear
    ctx.beginPath(); ctx.moveTo(-14, 18); ctx.lineTo(20, -30); ctx.stroke();
    ctx.fillStyle = '#e8ecf4';
    ctx.beginPath(); ctx.moveTo(20, -30); ctx.lineTo(13, -27); ctx.lineTo(18, -21); ctx.closePath(); ctx.fill();
    drawLantern(ctx, -15, 8, time, 1);
  } else if (unit.cls === 'archer') {
    cloak(26, 11, body);
    head(8);
    ctx.fillStyle = '#2c4a34'; // hood
    ctx.beginPath(); ctx.arc(0, -14, 9.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.strokeStyle = '#a4713a'; ctx.lineWidth = 3.4; // bow
    ctx.beginPath(); ctx.arc(12, -4, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 1.4;
    const bx = 12 + Math.cos(1.25) * 17, by = Math.sin(1.25) * 17;
    ctx.beginPath(); ctx.moveTo(bx, -4 - by); ctx.lineTo(bx, -4 + by); ctx.stroke();
    drawLantern(ctx, -14, 8, time, 1);
  } else if (unit.cls === 'mage') {
    cloak(30, 10, body);
    head(8);
    ctx.fillStyle = '#4c2f73'; // tall hat
    ctx.beginPath(); ctx.moveTo(-12, -17); ctx.lineTo(3, -38); ctx.lineTo(12, -17); ctx.closePath(); ctx.fill();
    ctx.fillRect(-14, -19, 28, 4.5);
    ctx.strokeStyle = '#3a2415'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(14, 19); ctx.lineTo(16, -12); ctx.stroke();
    const pulse = 0.75 + 0.25 * Math.sin(time * 4.5);
    ctx.fillStyle = 'rgba(255,140,60,' + pulse + ')'; // pyre orb
    ctx.beginPath(); ctx.arc(16, -16, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe6b0';
    ctx.beginPath(); ctx.arc(16, -16, 2.6, 0, Math.PI * 2); ctx.fill();
    drawLantern(ctx, -15, 8, time, 1);
  } else if (unit.cls === 'mender') {
    cloak(28, 11, body);
    head(8);
    ctx.fillStyle = '#c94f2a'; // red cross on the robe
    ctx.fillRect(-2.4, -4, 4.8, 15);
    ctx.fillRect(-7.5, 1, 15, 4.8);
    ctx.fillStyle = '#e8e0cc'; // headscarf
    ctx.beginPath(); ctx.arc(0, -14, 9.5, Math.PI, 0); ctx.fill();
    drawLantern(ctx, 15, 6, time, 1.1);
  } else if (unit.cls === 'wraith') {
    cloak(28, 14, body);
    ctx.fillStyle = 'rgba(190,210,245,0.25)'; // tattered hem
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6 - 3, 20); ctx.lineTo(i * 6, 12 + (i % 2 ? 4 : 0)); ctx.lineTo(i * 6 + 3, 20);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#141a2c'; // hood void
    ctx.beginPath(); ctx.arc(0, -13, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bfe0ff'; // cold eyes
    ctx.beginPath(); ctx.arc(-3, -13, 1.7, 0, Math.PI * 2); ctx.arc(3, -13, 1.7, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'husk') {
    cloak(38, 13, body);
    ctx.fillStyle = '#39445f'; // slag shoulder plates
    ctx.beginPath(); ctx.arc(-13, -8, 9, 0, Math.PI * 2); ctx.arc(13, -8, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#141a2c';
    ctx.beginPath(); ctx.arc(0, -13, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9a4d'; // ember cracks
    ctx.fillRect(-8, 2, 3, 12); ctx.fillRect(5, -2, 3, 14); ctx.fillRect(-2, 8, 9, 2.6);
    ctx.fillStyle = '#ffb37a';
    ctx.beginPath(); ctx.arc(-3, -13, 1.6, 0, Math.PI * 2); ctx.arc(3, -13, 1.6, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'spitter') {
    cloak(24, 9, body);
    ctx.strokeStyle = body; ctx.lineWidth = 7; // long neck
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.quadraticCurveTo(-8, -18, -3, -26); ctx.stroke();
    ctx.fillStyle = '#141a2c';
    ctx.beginPath(); ctx.arc(-3, -28, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bfe0ff';
    ctx.beginPath(); ctx.arc(-6, -28, 1.6, 0, Math.PI * 2); ctx.arc(0, -28, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(170,200,255,0.8)'; // ash glob
    ctx.beginPath(); ctx.arc(11, -14 + Math.sin(time * 3) * 2, 4, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'herald') {
    cloak(40, 16, body);
    ctx.fillStyle = '#232c4e'; // great mantle
    ctx.beginPath();
    ctx.moveTo(-21, 21); ctx.lineTo(-15, -12); ctx.lineTo(15, -12); ctx.lineTo(21, 21);
    ctx.quadraticCurveTo(0, 14, -21, 21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#141a2c';
    ctx.beginPath(); ctx.arc(0, -15, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8c42'; // burning crown
    for (let i = -2; i <= 2; i++) {
      const fx = i * 6;
      const fh = 12 - Math.abs(i) * 2 + Math.sin(time * 5 + i) * 2;
      ctx.beginPath();
      ctx.moveTo(fx - 3.4, -21); ctx.lineTo(fx, -21 - fh); ctx.lineTo(fx + 3.4, -21);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(-3.4, -15, 2, 0, Math.PI * 2); ctx.arc(3.4, -15, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8c42'; // chest ember
    ctx.beginPath(); ctx.arc(0, 2, 4.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawLantern(ctx, x, y, time, scale) {
  const flicker = 0.82 + 0.18 * Math.sin(time * 7 + x);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
  glow.addColorStop(0, 'rgba(255,196,100,' + 0.75 * flicker + ')');
  glow.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2415';
  ctx.fillRect(-4.5, -7, 9, 3);
  ctx.fillRect(-4.5, 5, 9, 3);
  ctx.fillStyle = 'rgba(255,214,130,' + flicker + ')';
  ctx.fillRect(-3.6, -4, 7.2, 9);
  ctx.strokeStyle = '#3a2415'; ctx.lineWidth = 1.2;
  ctx.strokeRect(-4.5, -7, 9, 15);
  ctx.restore();
}

// ---- board ---------------------------------------------------------------
function drawBoard(ctx, state, ui) {
  const time = ui.time;
  // board frame
  rr(ctx, BOARD.x - 8, BOARD.y - 8, BOARD.w + 16, BOARD.h + 16, 12);
  ctx.fillStyle = '#1b1530';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) drawTile(ctx, state, x, y, time);
  }

  // lantern light: warm tint on every lit tile (the core tactic, always on)
  const lit = litTiles(state);
  for (const k of lit) {
    const [x, y] = k.split(',').map(Number);
    ctx.fillStyle = 'rgba(255,170,70,0.14)';
    ctx.fillRect(BOARD.x + x * BOARD.tile, BOARD.y + y * BOARD.tile, BOARD.tile, BOARD.tile);
  }
  // big soft glows centred on each lantern-bearer
  for (const u of state.units) {
    if (!u.alive || u.lantern <= 0) continue;
    const { px, py } = tileCenter(u.x, u.y);
    const radius = u.lantern * BOARD.tile * 0.92;
    const flicker = 0.9 + 0.1 * Math.sin(time * 6 + u.id * 2.3);
    const glow = ctx.createRadialGradient(px, py, 6, px, py, radius);
    glow.addColorStop(0, 'rgba(255,190,95,' + 0.30 * flicker + ')');
    glow.addColorStop(0.65, 'rgba(255,150,60,' + 0.12 * flicker + ')');
    glow.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
  }

  // Herald telegraph: marked tiles where ash will fall
  for (const t of state.telegraph) {
    const px = BOARD.x + t.x * BOARD.tile;
    const py = BOARD.y + t.y * BOARD.tile;
    const pulse = 0.45 + 0.3 * Math.sin(time * 5);
    ctx.fillStyle = 'rgba(190,60,220,' + pulse * 0.55 + ')';
    ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
    ctx.strokeStyle = 'rgba(255,120,255,' + pulse + ')';
    ctx.lineWidth = 3;
    ctx.strokeRect(px + 3, py + 3, BOARD.tile - 6, BOARD.tile - 6);
    ctx.beginPath();
    ctx.moveTo(px + 14, py + 14); ctx.lineTo(px + BOARD.tile - 14, py + BOARD.tile - 14);
    ctx.moveTo(px + BOARD.tile - 14, py + 14); ctx.lineTo(px + 14, py + BOARD.tile - 14);
    ctx.stroke();
  }

  // attack-range overlay (red) under move overlay (blue) so both read
  if (ui.rangeTiles) {
    for (const t of ui.rangeTiles) {
      const px = BOARD.x + t.x * BOARD.tile;
      const py = BOARD.y + t.y * BOARD.tile;
      ctx.fillStyle = 'rgba(232,64,52,0.46)';
      ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
      ctx.strokeStyle = 'rgba(255,110,90,0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, BOARD.tile - 6, BOARD.tile - 6);
    }
  }
  if (ui.reach) {
    for (const node of ui.reach.values()) {
      if (ui.selected && node.x === ui.selected.x && node.y === ui.selected.y) continue;
      // move blue over range red blends purple where both apply
      const { px, py } = tileCenter(node.x, node.y);
      ctx.fillStyle = 'rgba(70,150,255,0.34)';
      ctx.fillRect(px - BOARD.tile / 2 + 2, py - BOARD.tile / 2 + 2, BOARD.tile - 4, BOARD.tile - 4);
      ctx.strokeStyle = 'rgba(140,200,255,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px - BOARD.tile / 2 + 3, py - BOARD.tile / 2 + 3, BOARD.tile - 6, BOARD.tile - 6);
      ctx.fillStyle = 'rgba(230,245,255,0.95)';
      ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // heal targets get a green cross marker
  if (ui.healTiles) {
    for (const t of ui.healTiles) {
      const { px, py } = tileCenter(t.x, t.y);
      ctx.fillStyle = 'rgba(80,220,130,0.30)';
      ctx.fillRect(px - 30, py - 30, 60, 60);
      ctx.fillStyle = '#7dffb0';
      ctx.fillRect(px - 3, py - 26, 6, 18);
      ctx.fillRect(px - 9, py - 20, 18, 6);
    }
  }
  // path preview to the hovered / cursor tile
  if (ui.pathPreview && ui.pathPreview.length > 1) {
    ctx.strokeStyle = 'rgba(255,246,220,0.95)';
    ctx.lineWidth = 4;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ui.pathPreview.forEach((p, i) => {
      const { px, py } = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // units, back row first; animation offsets come from ui.anim (unitId -> {dx,dy,flash})
  const sorted = state.units.filter((u) => u.alive).slice().sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const { px, py } = tileCenter(u.x, u.y);
    const anim = (ui.anim && ui.anim[u.id]) || {};
    const isSelected = ui.selected && ui.selected.id === u.id;
    const isTarget = ui.forecast && ui.forecast.defender.id === u.id;
    if (isSelected || isTarget) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 5);
      ctx.strokeStyle = isTarget ? 'rgba(255,80,60,' + pulse + ')' : 'rgba(255,220,130,' + pulse + ')';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(px - 31, py - 31, 62, 62);
    }
    if (u.side === 'ember' && !u.acted && state.phase === 'player' && ui.screen === 'battle') {
      // ready marker: small bouncing chevron over units that can still act
      const bounce = Math.abs(Math.sin(time * 3.4 + u.id)) * 4;
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.moveTo(px - 7, py - 44 - bounce);
      ctx.lineTo(px + 7, py - 44 - bounce);
      ctx.lineTo(px, py - 36 - bounce);
      ctx.closePath(); ctx.fill();
    }
    drawUnitFigure(ctx, u, px + (anim.dx || 0), py + 4 + (anim.dy || 0),
      u.boss ? 1.18 : 1, time, { dim: u.acted && u.side === 'ember' });
    if (anim.flash > 0) {
      ctx.fillStyle = 'rgba(255,240,220,' + Math.min(0.75, anim.flash) + ')';
      ctx.beginPath(); ctx.arc(px, py, 26, 0, Math.PI * 2); ctx.fill();
    }
    drawHpBar(ctx, u, px, py + 30);
    // name label, small but legible; boss gets the full title
    text(ctx, u.boss ? 'HERALD' : u.name, px, py - 34, u.boss ? 13 : 12,
      u.side === 'ember' ? '#ffe2b8' : '#c4d6f5', 'center', '700');
  }

  // keyboard cursor
  if (ui.cursor && ui.screen === 'battle') {
    const px = BOARD.x + ui.cursor.x * BOARD.tile;
    const py = BOARD.y + ui.cursor.y * BOARD.tile;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    const c = 13;
    for (const [cx, cy, sx, sy] of [[px, py, 1, 1], [px + 66, py, -1, 1], [px, py + 66, 1, -1], [px + 66, py + 66, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * c, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * c);
      ctx.stroke();
    }
  }

  // particles (embers, heal motes, ash)
  if (ui.particles) {
    for (const p of ui.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // floating combat text
  if (ui.floats) {
    for (const f of ui.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
      ctx.font = '800 ' + (f.size || 26) + 'px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10,6,20,0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}

function drawHpBar(ctx, unit, cx, cy) {
  const w = 46;
  const frac = Math.max(0, unit.hp / unit.maxHp);
  rr(ctx, cx - w / 2 - 1.5, cy - 5, w + 3, 13, 4);
  ctx.fillStyle = 'rgba(8,6,16,0.78)';
  ctx.fill();
  ctx.fillStyle = unit.side === 'ember'
    ? (frac > 0.35 ? '#ffb347' : '#ff5a3c')
    : (frac > 0.35 ? '#7fa6e8' : '#c46ae8');
  if (frac > 0) ctx.fillRect(cx - w / 2, cy - 3.5, w * frac, 10);
  text(ctx, unit.hp + '/' + unit.maxHp, cx, cy + 1.5, 11, '#fff6e0', 'center', '800');
}

// ---- chrome: top bar, side panel, forecast -------------------------------
function drawTopBar(ctx, state, ui) {
  const grad = ctx.createLinearGradient(0, 0, 0, 104);
  grad.addColorStop(0, '#241a3d');
  grad.addColorStop(1, '#191230');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, 104);
  ctx.fillStyle = 'rgba(255,179,71,0.5)';
  ctx.fillRect(0, 103, VIEW.w, 2);
  // little lantern mark
  drawLantern(ctx, 52, 50, ui.time, 1.7);
  text(ctx, 'EMBERFALL BANNER', 92, 40, 40, '#ffe2b8', 'left', '800');
  text(ctx, 'Hold the shrine. Position the light. Burn the ash.', 94, 76, 18, DIM, 'left', '600');
  // phase + turn, big and unambiguous
  const phaseLabel = state.phase === 'player' ? 'YOUR TURN'
    : state.phase === 'enemy' ? 'ASH PHASE'
    : state.phase === 'won' ? 'VICTORY' : 'DEFEAT';
  const phaseColor = state.phase === 'player' ? '#ffd98a'
    : state.phase === 'enemy' ? '#c4d6f5' : state.phase === 'won' ? '#9dffb0' : '#ff8a7a';
  panelBox(ctx, 696, 16, 388, 72, 'rgba(16,11,30,0.9)');
  text(ctx, phaseLabel, 890, 42, 30, phaseColor, 'center', '800');
  text(ctx, 'Turn ' + state.turn + '  ·  ' + state.map.name + '  ·  ' + state.diff.name,
    890, 72, 16, DIM, 'center', '600');
  const ashLeft = state.units.filter((u) => u.alive && u.side === 'ash').length;
  const emberLeft = state.units.filter((u) => u.alive && u.side === 'ember').length;
  text(ctx, 'Company ' + emberLeft + '/5', 1108, 34, 19, EMBER, 'left', '800');
  text(ctx, 'Wraiths ' + ashLeft + '/8', 1108, 62, 19, ASH, 'left', '800');
  if (state.shrineHeldTurns > 0) {
    text(ctx, 'SHRINE HELD ' + state.shrineHeldTurns + '/2!', 1108, 88, 16, '#ff8a7a', 'left', '800');
  }
}

function drawTurnOrder(ctx, state, ui) {
  const x = PANEL.x;
  const y = 118;
  panelBox(ctx, x, y, PANEL.w, 330);
  text(ctx, 'TURN ORDER', x + 18, y + 24, 21, GOLD, 'left', '800');
  text(ctx, 'fastest first · ✓ = acted', x + PANEL.w - 18, y + 24, 14, DIM, 'right', '600');
  const order = turnOrder(state);
  order.forEach((u, i) => {
    const ry = y + 48 + i * 21.5;
    if (ry > y + 322) return;
    const isSel = ui.selected && ui.selected.id === u.id;
    if (isSel) {
      rr(ctx, x + 8, ry - 10, PANEL.w - 16, 20, 5);
      ctx.fillStyle = 'rgba(255,170,70,0.22)';
      ctx.fill();
    }
    // mini figure
    drawUnitFigure(ctx, u, x + 30, ry + 3, 0.34, ui.time, { still: true, dim: u.acted });
    const label = u.boss ? 'Cinder Herald' : u.name + ' · ' + CLASSES[u.cls].name;
    text(ctx, label, x + 52, ry, 16.5, u.acted ? '#8d84a5' : (u.side === 'ember' ? '#ffe2b8' : '#c4d6f5'),
      'left', isSel ? '800' : '600');
    // hp mini-bar
    const bx = x + 252;
    ctx.fillStyle = 'rgba(8,6,16,0.8)';
    ctx.fillRect(bx, ry - 5, 74, 10);
    ctx.fillStyle = u.side === 'ember' ? '#ffb347' : '#7fa6e8';
    ctx.fillRect(bx, ry - 5, 74 * Math.max(0, u.hp / u.maxHp), 10);
    text(ctx, u.hp + '/' + u.maxHp, bx + 82, ry, 14, DIM, 'left', '700');
    if (u.acted) text(ctx, '✓', x + PANEL.w - 16, ry, 17, '#9dffb0', 'right', '800');
    else if (u.side === 'ember' && state.phase === 'player') {
      text(ctx, '●', x + PANEL.w - 16, ry, 13, GOLD, 'right', '800');
    }
  });
}

function drawSelectedCard(ctx, state, ui) {
  const x = PANEL.x;
  const y = 458;
  panelBox(ctx, x, y, PANEL.w, 168);
  const u = ui.inspect || ui.selected;
  if (!u) {
    text(ctx, 'OBJECTIVE', x + 18, y + 26, 20, GOLD, 'left', '800');
    const lines = [
      'Destroy all 8 wraiths, Herald included.',
      'Lose if Sera falls, or a wraith holds the',
      'shrine at the end of two ash phases.',
      '',
      'Lantern light: allies +2 DEF inside it,',
      'wraiths burn inside it. Blue = move,',
      'red = range. Click a lantern-bearer.',
    ];
    lines.forEach((line, i) => text(ctx, line, x + 18, y + 56 + i * 17, 16, INK, 'left', '600'));
    return;
  }
  drawUnitFigure(ctx, u, x + 52, y + 52, 1.05, ui.time, { still: true });
  const cls = CLASSES[u.cls];
  text(ctx, u.boss ? 'Cinder Herald' : u.name, x + 104, y + 30, 26,
    u.side === 'ember' ? '#ffe2b8' : '#c4d6f5', 'left', '800');
  text(ctx, cls.name + (u.side === 'ember' ? ' · lantern ' + u.lantern : ' · ash'),
    x + 104, y + 56, 16, DIM, 'left', '600');
  const stats = 'HP ' + u.hp + '/' + u.maxHp + '   MOVE ' + u.move +
    '   ATK ' + u.atk + '   DEF ' + u.def +
    '   RNG ' + u.range[0] + (u.range[1] > u.range[0] ? '-' + u.range[1] : '');
  text(ctx, stats, x + 18, y + 96, 18, INK, 'left', '800');
  // hp bar
  ctx.fillStyle = 'rgba(8,6,16,0.8)';
  ctx.fillRect(x + 18, y + 110, PANEL.w - 36, 12);
  ctx.fillStyle = u.side === 'ember' ? '#ffb347' : '#7fa6e8';
  ctx.fillRect(x + 18, y + 110, (PANEL.w - 36) * Math.max(0, u.hp / u.maxHp), 12);
  const skill = cls.skill;
  const cd = u.cooldown > 0 ? ' (ready in ' + u.cooldown + ')' : '';
  text(ctx, 'Skill: ' + skill.name + cd, x + 18, y + 138, 16.5, GOLD, 'left', '700');
  text(ctx, skill.text, x + 18, y + 157, 15, DIM, 'left', '600');
}

// Forecast popup geometry is shared with main.js for its two buttons.
export const FORECAST = { x: 208, y: 436, w: 432, h: 252 };
export function forecastButtons() {
  return [
    { id: 'confirm-attack', x: FORECAST.x + 24, y: FORECAST.y + FORECAST.h - 62,
      w: 184, h: 46, label: '⚔  STRIKE', enabled: true, primary: true, font: 20 },
    { id: 'cancel-attack', x: FORECAST.x + FORECAST.w - 208, y: FORECAST.y + FORECAST.h - 62,
      w: 184, h: 46, label: 'Hold (Esc)', enabled: true, font: 19 },
  ];
}

function drawForecast(ctx, state, ui) {
  const f = ui.forecast;
  if (!f) return;
  const { attacker, defender, fc } = f;
  // dim the board a little so the popup owns the eye
  ctx.fillStyle = 'rgba(10,7,22,0.35)';
  ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  panelBox(ctx, FORECAST.x, FORECAST.y, FORECAST.w, FORECAST.h, 'rgba(22,16,40,0.97)');
  text(ctx, 'DAMAGE FORECAST', FORECAST.x + FORECAST.w / 2, FORECAST.y + 26, 19, GOLD, 'center', '800');
  drawUnitFigure(ctx, attacker, FORECAST.x + 58, FORECAST.y + 88, 1.05, ui.time, { still: true });
  drawUnitFigure(ctx, defender, FORECAST.x + FORECAST.w - 58, FORECAST.y + 88, 1.05, ui.time, { still: true });
  text(ctx, attacker.name, FORECAST.x + 58, FORECAST.y + 132, 17, '#ffe2b8', 'center', '800');
  text(ctx, defender.boss ? 'Herald' : defender.name, FORECAST.x + FORECAST.w - 58, FORECAST.y + 132, 17, '#c4d6f5', 'center', '800');
  text(ctx, '⚔', FORECAST.x + FORECAST.w / 2, FORECAST.y + 74, 30, GOLD, 'center', '800');
  const hpAfter = Math.max(0, defender.hp - fc.damage);
  text(ctx, defender.hp + ' → ' + hpAfter + ' HP', FORECAST.x + FORECAST.w / 2, FORECAST.y + 104, 21,
    fc.kills ? '#ff8a7a' : INK, 'center', '800');
  text(ctx, fc.kills ? 'DEALS ' + fc.damage + ' — DESTROYED!' : 'Deals ' + fc.damage + ' damage',
    FORECAST.x + FORECAST.w / 2, FORECAST.y + 130, 18, fc.kills ? '#ff8a7a' : '#ffd98a', 'center', '800');
  const mods = fc.parts.join(' · ');
  text(ctx, mods, FORECAST.x + FORECAST.w / 2, FORECAST.y + 150, 14.5, DIM, 'center', '600');
  let counterLine = 'No counterattack (out of its range)';
  if (fc.canCounter) {
    counterLine = 'Counter: ' + fc.counter + ' damage' + (fc.counterKills ? ' — YOU WOULD FALL!' : '');
  }
  if (fc.splash.length) counterLine += ' · Nova splash 5 ×' + fc.splash.length;
  text(ctx, counterLine, FORECAST.x + FORECAST.w / 2, FORECAST.y + 170, 15.5,
    fc.counterKills ? '#ff8a7a' : '#c4d6f5', 'center', '700');
  for (const b of forecastButtons()) drawButton(ctx, b, ui.time);
}

// ---- overlays: menu, help, end screens -----------------------------------
function drawMenu(ctx, state, ui) {
  // translucent veil: the live battle (grid, both forces, lanterns) shows through
  ctx.fillStyle = 'rgba(12,8,26,0.34)';
  ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  const cx = BOARD.x + BOARD.w / 2;
  drawLantern(ctx, cx - 252, 196, ui.time, 2.1);
  drawLantern(ctx, cx + 252, 196, ui.time, 2.1);
  ctx.font = '800 64px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(10,6,20,0.85)';
  ctx.strokeText('EMBERFALL', cx, 178);
  ctx.fillStyle = '#ffe2b8';
  ctx.fillText('EMBERFALL', cx, 178);
  ctx.font = '800 44px Georgia, serif';
  ctx.strokeText('B A N N E R', cx, 232);
  ctx.fillStyle = GOLD;
  ctx.fillText('B A N N E R', cx, 232);
  text(ctx, 'A lantern-lit tactics game: five bearers, eight wraiths, one shrine.',
    cx, 272, 19, INK, 'center', '600');
  text(ctx, 'Light is armour for you and fire for them. Position it well.',
    cx, 298, 17, DIM, 'center', '600');
  text(ctx, 'DIFFICULTY', cx - 210, 340, 16, GOLD, 'center', '800');
  text(ctx, 'MAP', cx + 210, 340, 16, GOLD, 'center', '800');
  // buttons themselves are drawn by drawScene from ui.buttons
  const hintY = 648;
  text(ctx, 'Click a bearer → blue tiles move → red tiles strike. Forecast before every blow.',
    cx, hintY, 17, INK, 'center', '700');
  text(ctx, 'Keys: arrows/WASD + Enter · E end turn · U undo · M mute · H help',
    cx, hintY + 26, 15, DIM, 'center', '600');
}

function drawHelp(ctx, ui) {
  ctx.fillStyle = 'rgba(10,7,22,0.72)';
  ctx.fillRect(0, 104, VIEW.w, VIEW.h - 104);
  panelBox(ctx, 290, 170, 700, 470, 'rgba(22,16,40,0.98)');
  text(ctx, 'HOW THE LIGHT WORKS', 640, 212, 30, GOLD, 'center', '800');
  RULES.forEach((line, i) => {
    text(ctx, line, 640, 262 + i * 30, 19, INK, 'center', '600');
  });
  text(ctx, 'Terrain:  pinewood +2 DEF · high ground +2 ATK/+1 RNG · shrine +2 DEF · river blocks',
    640, 262 + RULES.length * 30 + 12, 16, DIM, 'center', '600');
}

function drawEndScreen(ctx, state, ui) {
  const won = state.phase === 'won';
  ctx.fillStyle = won ? 'rgba(26,20,8,0.55)' : 'rgba(10,8,26,0.62)';
  ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  const cx = BOARD.x + BOARD.w / 2;
  panelBox(ctx, cx - 300, 168, 600, 430, 'rgba(22,16,40,0.96)');
  if (won) {
    // banner raised at the shrine, company standing around it
    const banner = state.units.find((u) => u.cls === 'banner');
    if (banner) drawUnitFigure(ctx, banner, cx, 268, 1.7, ui.time, {});
    text(ctx, 'VICTORY — THE PASS HOLDS', cx, 348, 36, '#9dffb0', 'center', '800');
    text(ctx, 'Dawn comes up the river. The lanterns can rest.', cx, 382, 18, DIM, 'center', '600');
  } else {
    text(ctx, 'THE LIGHT GOES OUT', cx, 240, 40, '#ff8a7a', 'center', '800');
    const reason = state.shrineHeldTurns >= 2
      ? 'The shrine went cold under a wraith’s hand.'
      : 'Sera fell, and with her the great light.';
    text(ctx, reason, cx, 284, 19, INK, 'center', '600');
    text(ctx, 'The ash keeps the pass tonight. Try the light differently.',
      cx, 314, 17, DIM, 'center', '600');
  }
  const score = scoreBreakdown(state);
  let y = won ? 424 : 372;
  for (const [label, points] of score.rows) {
    text(ctx, label, cx - 240, y, 18, INK, 'left', '600');
    text(ctx, String(points), cx + 240, y, 18, GOLD, 'right', '800');
    y += 27;
  }
  ctx.fillStyle = 'rgba(255,179,71,0.5)';
  ctx.fillRect(cx - 240, y - 12, 480, 2);
  text(ctx, 'SCORE', cx - 240, y + 12, 21, INK, 'left', '800');
  text(ctx, String(score.total), cx + 240, y + 12, 26, GOLD, 'right', '800');
}

function drawLogStrip(ctx, state, ui) {
  panelBox(ctx, 28, 724, 792, 62, 'rgba(18,13,34,0.92)');
  const last = state.log.slice(-2);
  last.forEach((line, i) => {
    const shown = line.length > 74 ? line.slice(0, 73) + '…' : line;
    text(ctx, shown, 46, 742 + i * 25, 15.5, i === last.length - 1 ? INK : DIM, 'left', '600');
  });
  if (ui.hint) {
    ctx.font = '700 15px Georgia, serif';
    const w = ctx.measureText(ui.hint).width;
    ctx.fillStyle = 'rgba(18,13,34,0.92)';
    ctx.fillRect(812 - w - 14, 728, w + 14, 26);
    text(ctx, ui.hint, 804, 742, 15, GOLD, 'right', '700');
  }
}

// Phase banner sweep ("ASH PHASE" / "YOUR TURN") drawn over the board.
function drawPhaseBanner(ctx, ui) {
  if (!ui.phaseBanner || ui.phaseBanner.life <= 0) return;
  const b = ui.phaseBanner;
  const alpha = Math.min(1, b.life * 2.2);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(12,8,26,0.55)';
  ctx.fillRect(BOARD.x, 392, BOARD.w, 92);
  ctx.font = '800 52px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(10,6,20,0.9)';
  ctx.strokeText(b.text, BOARD.x + BOARD.w / 2, 438);
  ctx.fillStyle = b.color;
  ctx.fillText(b.text, BOARD.x + BOARD.w / 2, 438);
  ctx.globalAlpha = 1;
}

// ---- the scene -------------------------------------------------------------
export function drawScene(ctx, state, ui) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  bg.addColorStop(0, '#201736');
  bg.addColorStop(1, '#141021');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.save();
  if (ui.shake > 0) {
    const s = ui.shake * 9;
    ctx.translate(Math.sin(ui.time * 71) * s, Math.cos(ui.time * 83) * s * 0.7);
  }
  drawTopBar(ctx, state, ui);
  drawBoard(ctx, state, ui);
  drawTurnOrder(ctx, state, ui);
  drawSelectedCard(ctx, state, ui);
  drawLogStrip(ctx, state, ui);
  if (ui.screen === 'menu') drawMenu(ctx, state, ui);
  if (ui.screen === 'help') drawHelp(ctx, ui);
  if (ui.screen === 'end') drawEndScreen(ctx, state, ui);
  drawForecast(ctx, state, ui);
  drawPhaseBanner(ctx, ui);
  for (const b of ui.buttons || []) drawButton(ctx, b, ui.time);
  ctx.restore();
  // vignette
  const vig = ctx.createRadialGradient(640, 400, 420, 640, 400, 860);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(5,3,12,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}
