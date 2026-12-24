// Drawing. Reads the world, never changes it.
//
// Three layers: the cells as chunky pixels, a soft glow made from only the hot
// cells, and things that are not cells (vault doors, the match, sparks, rings).

import { W, H } from './sim.js';
import {
  EMPTY, STONE, WOOD, OIL, WATER, ICE, POWDER, FIRE, STEAM, SMOKE, GOLD, VAULT, FUSE, SCRAP, IRON,
  PIECES, eachPieceCell, pieceSize,
} from './materials.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
let cell = 6;                                  // canvas pixels per cell

const layer = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const cells = layer(W, H);
const cellsCtx = cells.getContext('2d');
const img = cellsCtx.createImageData(W, H);
const px = img.data;
const hot = layer(W, H);
const hotCtx = hot.getContext('2d');
const hotImg = hotCtx.createImageData(W, H);
const hp = hotImg.data;
const glowA = layer(W >> 1, H >> 1);
const glowB = layer(W >> 3, H >> 3);
let backdrop = null;

export const cam = { zoom: 1, x: W / 2, y: H / 2, shake: 0, flash: 0 };
const sparks = [];
const rings = [];
const floats = [];

export function resize(cssW, cssH) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  cell = Math.max(2, Math.min(9, Math.round((cssW * dpr) / W)));
  canvas.width = W * cell;
  canvas.height = H * cell;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  backdrop = paintBackdrop();
}

function paintBackdrop() {
  const c = layer(W * cell, H * cell);
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#1b1630');
  sky.addColorStop(0.6, '#241b3d');
  sky.addColorStop(1, '#2e1f42');
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);
  // Faint brickwork, so the empty space reads as a room.
  g.strokeStyle = 'rgba(255,255,255,.028)';
  g.lineWidth = Math.max(1, cell * 0.4);
  const bw = 20 * cell;
  const bh = 10 * cell;
  for (let r = 0; r * bh < c.height; r++) {
    for (let q = -1; q * bw < c.width; q++) g.strokeRect(q * bw + (r % 2 ? bw / 2 : 0), r * bh, bw, bh);
  }
  const v = g.createRadialGradient(c.width / 2, c.height * 0.45, c.width * 0.3, c.width / 2, c.height * 0.5, c.height * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(6,3,16,.62)');
  g.fillStyle = v;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// --- cells -------------------------------------------------------------------

const lit = [0, 0, 0, 255];
function colour(m, a, sh, x, y, over, depth, tick) {
  const v = (sh & 31) - 16;                    // each cell's own little variation
  let r = 0; let g = 0; let b = 0; let al = 255;
  switch (m) {
    case STONE: {
      const d = Math.min(depth, 14) / 14;
      if (depth === 0) { r = 128; g = 132; b = 184; } else if (depth === 1) { r = 92; g = 95; b = 142; } else { r = 72 - 34 * d; g = 74 - 37 * d; b = 114 - 48 * d; }
      r += v * 0.35; g += v * 0.35; b += v * 0.35; break;
    }
    case IRON:
      r = 92; g = 102; b = 122; if ((x + y) % 8 < 2) { r += 20; g += 20; b += 22; }
      if (over !== IRON) { r += 40; g += 40; b += 42; } break;
    case WOOD:
      r = 186; g = 118; b = 62; if (((y * 3 + (sh & 1)) & 3) === 0) { r -= 34; g -= 28; b -= 16; }
      if (over !== WOOD) { r += 30; g += 26; b += 18; } r += v * 0.6; g += v * 0.5; break;
    case OIL:
      r = 138; g = 66; b = 226; if (over !== OIL) { r = 206; g = 156; b = 255; } r += v * 0.5; b += v * 0.5; break;
    case WATER:
      r = 44; g = 128; b = 246; if (over !== WATER) { r = 156; g = 214; b = 255; } g += v * 0.5; al = 235; break;
    case ICE:
      r = 168; g = 220; b = 250; if ((x * 2 + y) % 11 < 2) { r = 226; g = 246; b = 255; } if (over !== ICE) { r = 240; g = 251; b = 255; } r += v * 0.4; break;
    case POWDER: r = 236 + v; g = 70 + v * 1.4; b = 82 + v; if ((sh & 7) === 0) { r = 255; g = 150; b = 130; } break;
    case GOLD:
      r = 255; g = 200 + v; b = 52 + v; if (((sh + tick) & 63) < 3) { r = 255; g = 255; b = 225; } break;
    case SCRAP: r = 132 + v; g = 142 + v; b = 166 + v; break;
    case VAULT: r = 118; g = 128; b = 156; if (over !== VAULT) { r = 182; g = 192; b = 218; } r += v * 0.4; g += v * 0.4; b += v * 0.4; break;
    case FUSE: if ((x + y) & 2) { r = 244; g = 226; b = 178; } else { r = 206; g = 172; b = 116; } break;
    case FIRE:
      if (a > 9) { r = 255; g = 246; b = 190; } else if (a > 5) { r = 255; g = 194; b = 64; } else { r = 255; g = 112; b = 38; al = 220; } break;
    case STEAM: r = 214; g = 226; b = 244; al = 34 + (a >> 1); break;
    case SMOKE: r = 120; g = 108; b = 136; al = Math.min(90, a * 2); break;
    default: al = 0;
  }
  // Burning things char and glow.
  if (a && (m === WOOD || m === OIL || m === FUSE || m === POWDER)) {
    const f = ((sh + tick * 5) & 63) < 34;
    if (f) { r = 255; g = 170; b = 60; } else if (m === WOOD) { r = 90; g = 42; b = 30; } else { r = 255; g = 110; b = 44; }
  }
  lit[0] = r; lit[1] = g; lit[2] = b; lit[3] = al;
}

const isHot = (m, a) => m === FIRE || (a && (m === WOOD || m === OIL || m === FUSE || m === POWDER));

function paintCells(s) {
  const { mat, aux, shade, tick } = s;
  for (let x = 0; x < W; x++) {
    let over = EMPTY;
    let depth = 0;
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      const m = mat[i];
      depth = m === STONE && over === STONE ? depth + 1 : 0;
      const o = i * 4;
      if (m === EMPTY) { px[o + 3] = 0; hp[o + 3] = 0; over = m; continue; }
      colour(m, aux[i], shade[i], x, y, over, depth, tick);
      px[o] = lit[0]; px[o + 1] = lit[1]; px[o + 2] = lit[2]; px[o + 3] = lit[3];
      if (isHot(m, aux[i])) { hp[o] = lit[0]; hp[o + 1] = lit[1] * 0.8; hp[o + 2] = lit[2] * 0.6; hp[o + 3] = 255; } else hp[o + 3] = 0;
      over = m;
    }
  }
  for (let k = 0; k < s.fly; k++) {
    const x = s.fx[k] >> 8;
    const y = s.fy[k] >> 8;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const o = (y * W + x) * 4;
    colour(s.fm[k], s.fa[k], s.fs[k], x, y, s.fm[k], 5, tick);
    px[o] = lit[0]; px[o + 1] = lit[1]; px[o + 2] = lit[2]; px[o + 3] = 255;
    if (s.fm[k] === GOLD || isHot(s.fm[k], s.fa[k])) { hp[o] = lit[0]; hp[o + 1] = lit[1] * 0.8; hp[o + 2] = lit[2] * 0.4; hp[o + 3] = s.fm[k] === GOLD ? 120 : 255; }
  }
  cellsCtx.putImageData(img, 0, 0);
  hotCtx.putImageData(hotImg, 0, 0);
}

function glow() {
  for (const [c, w, h] of [[glowA, W >> 1, H >> 1], [glowB, W >> 3, H >> 3]]) {
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.clearRect(0, 0, w, h);
    g.drawImage(hot, 0, 0, w, h);
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 0.55;
  ctx.drawImage(glowA, 0, 0, W * cell, H * cell);
  ctx.globalAlpha = 0.8;
  ctx.drawImage(glowB, 0, 0, W * cell, H * cell);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// --- things that are not cells -------------------------------------------------

function drawVault(v, s) {
  if (v.open) return;
  const c = cell;
  const x = (v.x + 3) * c;
  const y = (v.y + 3) * c;
  const w = (v.w - 6) * c;
  const h = (v.h - 6) * c;
  const hurt = 1 - Math.max(0, v.hp) / v.max;
  const since = v.hit ? s.tick - v.hit : 99;
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#5f6a8c');
  g.addColorStop(0.5, '#454e6e');
  g.addColorStop(1, '#30374f');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (since < 14) { ctx.fillStyle = `rgba(255,170,80,${0.6 * (1 - since / 14)})`; ctx.fillRect(x, y, w, h); }
  // The wheel.
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.34;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(hurt * 1.6 + Math.sin(since * 1.7) * Math.max(0, 12 - since) * 0.03);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1d2236';
  ctx.lineWidth = c * 2.6;
  wheel(r);
  ctx.strokeStyle = '#ffcf4d';
  ctx.lineWidth = c * 1.3;
  wheel(r);
  ctx.fillStyle = '#fff1c4';
  ctx.beginPath(); ctx.arc(0, 0, c * 1.4, 0, 7); ctx.fill();
  ctx.restore();
  // Bolts.
  ctx.fillStyle = 'rgba(220,228,250,.75)';
  for (const [bx, by] of [[x + c * 1.6, y + c * 1.6], [x + w - c * 1.6, y + c * 1.6], [x + c * 1.6, y + h - c * 1.6], [x + w - c * 1.6, y + h - c * 1.6]]) {
    ctx.beginPath(); ctx.arc(bx, by, c * 0.7, 0, 7); ctx.fill();
  }
  // Cracks grow with damage.
  if (hurt > 0.08) {
    ctx.strokeStyle = `rgba(255,${190 - hurt * 90},90,.95)`;
    ctx.lineWidth = c * 0.7;
    ctx.beginPath();
    const n = 3 + Math.floor(hurt * 6);
    for (let k = 0; k < n; k++) {
      const a = k * 2.4 + v.x;
      let qx = cx + Math.cos(a) * w * 0.55;
      let qy = cy + Math.sin(a) * h * 0.55;
      ctx.moveTo(qx, qy);
      for (let j = 1; j <= 3; j++) {
        qx -= Math.cos(a + (j % 2 ? 0.7 : -0.7)) * w * 0.12 * (0.5 + hurt);
        qy -= Math.sin(a + (j % 2 ? 0.7 : -0.7)) * h * 0.12 * (0.5 + hurt);
        ctx.lineTo(qx, qy);
      }
    }
    ctx.stroke();
  }
}

function wheel(r) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3 + 0.3;
    ctx.moveTo(-Math.cos(a) * r * 1.35, -Math.sin(a) * r * 1.35);
    ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35);
  }
  ctx.stroke();
}

function drawMatch(s, level, setup, time) {
  if (!setup && s.tick > 130) return;
  const c = cell;
  const [mx, my] = level.match;
  const x = (mx + 0.5) * c;
  const y = (my + 0.5) * c;
  if (setup) {
    const p = 0.5 + 0.5 * Math.sin(time * 4);
    ctx.strokeStyle = `rgba(255,207,77,${0.35 + 0.5 * p})`;
    ctx.lineWidth = c * 0.8;
    ctx.beginPath(); ctx.arc(x, y - c * 3, c * (8 + p * 1.6), 0, 7); ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.5);
  ctx.fillStyle = '#e9cf9d';
  ctx.fillRect(-c * 0.8, -c * 11, c * 1.6, c * 11);
  ctx.fillStyle = s.tick >= 40 && !setup ? '#4a2a2a' : '#ff4d5e';
  ctx.beginPath(); ctx.ellipse(0, -c * 0.4, c * 1.7, c * 2.2, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath(); ctx.arc(-c * 0.5, -c * 1.2, c * 0.5, 0, 7); ctx.fill();
  ctx.restore();
}

function drawNogo(level) {
  for (const [x, y, w, h] of level.nogo || []) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x * cell, y * cell, w * cell, h * cell); ctx.clip();
    ctx.strokeStyle = 'rgba(255,90,110,.28)';
    ctx.lineWidth = cell;
    for (let q = -h; q < w; q += 6) { ctx.beginPath(); ctx.moveTo((x + q) * cell, (y + h) * cell); ctx.lineTo((x + q + h) * cell, y * cell); ctx.stroke(); }
    ctx.restore();
  }
}

const edge = new Uint8Array(W * H);

/** The pile or puddle a held piece would become, drawn over the board. */
function drawLanding(land, time) {
  const c = cell;
  const { s, cells: list } = land;
  for (const i of list) edge[i] = 1;
  ctx.globalAlpha = 0.62 + 0.14 * Math.sin(time * 6);
  for (const i of list) {
    const x = i % W;
    const y = (i / W) | 0;
    colour(s.mat[i], 0, s.shade[i], x, y, y > 0 ? s.mat[i - W] : 0, 3, 0);
    ctx.fillStyle = `rgb(${lit[0] | 0},${lit[1] | 0},${lit[2] | 0})`;
    ctx.fillRect(x * c, y * c, c, c);
  }
  // A light line around the whole shape, so it reads as "this is where it goes".
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#ffffff';
  const t = Math.max(1, c * 0.32);
  for (const i of list) {
    const x = i % W;
    const y = (i / W) | 0;
    if (y === 0 || !edge[i - W]) ctx.fillRect(x * c, y * c - t, c, t);
    if (y === H - 1 || !edge[i + W]) ctx.fillRect(x * c, (y + 1) * c, c, t);
    if (x === 0 || !edge[i - 1]) ctx.fillRect(x * c - t, y * c, t, c);
    if (x === W - 1 || !edge[i + 1]) ctx.fillRect((x + 1) * c, y * c, t, c);
  }
  ctx.globalAlpha = 1;
  for (const i of list) edge[i] = 0;
}

/** What is in the hand: a bag or flask of something loose, or the solid thing. */
function drawHeld(g, time) {
  const c = cell;
  const p = PIECES[g.kind];
  const bad = !g.at;
  const solid = !p.r;
  const cx = g.x;
  const cy = g.y;
  const half = solid ? p.h / 2 : p.r + 2;
  let bottom = 0;
  if (g.land) for (const i of g.land.cells) bottom = Math.max(bottom, (i / W) | 0);
  if (g.at && bottom > cy + half + 5) {        // the way down
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = c * 0.6;
    ctx.setLineDash([c * 1.4, c * 2]);
    ctx.lineDashOffset = -time * c * 14;
    ctx.beginPath(); ctx.moveTo(g.at.x * c, (cy + half) * c); ctx.lineTo(g.at.x * c, bottom * c); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(cx * c, cy * c);
  ctx.globalAlpha = bad ? 0.5 : solid ? 0.95 : 1;
  if (!solid) {
    ctx.fillStyle = 'rgba(12,6,24,.35)';
    ctx.beginPath(); ctx.arc(0, c * 1.4, (p.r + 2) * c, 0, 7); ctx.fill();
  }
  eachPieceCell(g.kind, 0, 0, (x, y) => {
    colour(p.mat, 0, (x * 37 + y * 91) & 255, x + 40, y + 40, 99, 3, 0);
    ctx.fillStyle = bad ? '#ff4d5e' : `rgb(${lit[0] | 0},${lit[1] | 0},${lit[2] | 0})`;
    ctx.fillRect(x * c, y * c, c + 0.5, c + 0.5);
  });
  if (!solid) {
    const cloth = p.mat === POWDER;
    ctx.strokeStyle = cloth ? '#ffd9b0' : 'rgba(255,255,255,.85)';
    ctx.lineWidth = c * 1.1;
    ctx.beginPath(); ctx.arc(c / 2, c / 2, (p.r + 1.2) * c, 0, 7); ctx.stroke();
    ctx.fillStyle = cloth ? '#ffd9b0' : '#d7a467';
    ctx.fillRect(-c * 2, -(p.r + 4) * c, c * 5, c * 3);
    if (!cloth) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-c * 3, -c * 3, c * 1.1, c * 2.2, 0.7, 0, 7); ctx.fill(); }
  } else {
    const { w, h } = pieceSize(g.kind);
    ctx.strokeStyle = bad ? '#ffb3ba' : '#fff';
    ctx.lineWidth = c * 0.5;
    ctx.strokeRect(-(w >> 1) * c, -(h >> 1) * c, w * c, h * c);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Marks where pieces meet something: amber = fire crosses, blue = water. */
function drawTouch(t, time) {
  const c = cell;
  const x = (t.x + 0.5) * c;
  const y = (t.y + 0.5) * c;
  const p = 0.5 + 0.5 * Math.sin(time * 5 + t.x);
  ctx.fillStyle = t.wet ? 'rgba(63,167,255,.35)' : 'rgba(255,190,60,.35)';
  ctx.beginPath(); ctx.arc(x, y, c * (3 + p * 1.2), 0, 7); ctx.fill();
  ctx.fillStyle = t.wet ? '#9fdcff' : '#ffe08a';
  ctx.strokeStyle = 'rgba(20,10,30,.8)';
  ctx.lineWidth = c * 0.6;
  ctx.beginPath();
  if (t.wet) {                                 // a drop
    ctx.moveTo(x, y - c * 2.6);
    ctx.quadraticCurveTo(x + c * 2.4, y + c * 0.4, x, y + c * 1.8);
    ctx.quadraticCurveTo(x - c * 2.4, y + c * 0.4, x, y - c * 2.6);
  } else {                                     // a four-pointed spark
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + time * 0.8;
      const r = c * (k % 2 ? 0.9 : 2.5 + p * 0.5);
      ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
  }
  ctx.stroke(); ctx.fill();
}

/** The held powder's blast: anything outside this ring is safe from it. */
function drawReach(q, time) {
  const c = cell;
  ctx.strokeStyle = 'rgba(255,150,80,.75)';
  ctx.fillStyle = 'rgba(255,120,60,.1)';
  ctx.lineWidth = c * 0.6;
  ctx.setLineDash([c * 2.4, c * 1.8]);
  ctx.lineDashOffset = -time * c * 5;
  ctx.beginPath(); ctx.arc(q.x * c, q.y * c, q.r * c, 0, 7); ctx.fill(); ctx.stroke();
  ctx.setLineDash([]);
}

// --- effects -----------------------------------------------------------------

function spark(x, y, vx, vy, life, col, size = 1) {
  if (sparks.length > 420) sparks.shift();
  sparks.push({ x, y, vx, vy, life, max: life, col, size });
}
const R = (a, b) => a + Math.random() * (b - a);

export function boom(e) {
  rings.push({ x: e.x, y: e.y, r: 2, to: e.reach * 2.1, t: 0 });
  cam.shake = Math.min(9, cam.shake + 1.2 + e.n / 34);
  cam.flash = Math.min(0.55, cam.flash + e.n / 520);
  for (let k = 0; k < 8 + e.n / 7; k++) {
    const a = R(0, 6.28);
    const v = R(20, 60 + e.reach * 4);
    spark(e.x, e.y, Math.cos(a) * v, Math.sin(a) * v - 20, R(0.25, 0.8), ['#fff3c0', '#ffc24a', '#ff7a30'][k % 3], R(0.6, 1.5));
  }
}

export function opened(e) {
  cam.shake = 13;
  cam.flash = 0.85;
  rings.push({ x: e.x, y: e.y, r: 4, to: 70, t: 0 }, { x: e.x, y: e.y, r: 2, to: 46, t: -0.08 });
  for (let k = 0; k < 90; k++) {
    const a = R(-3.0, -0.14);
    const v = R(40, 170);
    spark(e.x + R(-8, 8), e.y, Math.cos(a) * v, Math.sin(a) * v, R(0.6, 1.7), ['#fff7cf', '#ffd84d', '#ffb52e'][k % 3], R(0.7, 1.7));
  }
}

/** A piece has just come to rest against something. */
export function link(t) {
  rings.push({ x: t.x, y: t.y, r: 1, to: 11, t: 0, col: t.wet ? '110,195,255' : '255,214,140' });
  for (let k = 0; k < 6; k++) spark(t.x, t.y, R(-26, 26), R(-46, -8), R(0.2, 0.5), t.wet ? '#9fdcff' : '#ffe08a', 0.9);
}

export function chips(i) {
  const x = i % W;
  const y = (i / W) | 0;
  spark(x, y, R(-40, 40), R(-60, 0), R(0.3, 0.7), '#a9aed8', 0.9);
}

/** One counter, not a pile of them: a new number takes over from the last. */
export function count(text, x, y, col = '#fff', big = 1) { floats.length = 0; floats.push({ text, x: Math.max(12, Math.min(W - 12, x)), y, t: 0, col, big }); }
export function clearFx() { sparks.length = 0; rings.length = 0; floats.length = 0; cam.shake = 0; cam.flash = 0; }

function drawFx(dt) {
  const c = cell;
  ctx.globalCompositeOperation = 'lighter';
  for (let k = rings.length - 1; k >= 0; k--) {
    const q = rings[k];
    q.t += dt * 2.6;
    if (q.t >= 1) { rings.splice(k, 1); continue; }
    if (q.t < 0) continue;
    const r = q.r + (q.to - q.r) * (1 - (1 - q.t) ** 3);
    ctx.strokeStyle = `rgba(${q.col || '255,214,140'},${0.75 * (1 - q.t)})`;
    ctx.lineWidth = c * (3.2 * (1 - q.t) + 0.4);
    ctx.beginPath(); ctx.arc(q.x * c, q.y * c, r * c, 0, 7); ctx.stroke();
  }
  for (let k = sparks.length - 1; k >= 0; k--) {
    const p = sparks[k];
    p.life -= dt;
    if (p.life <= 0) { sparks.splice(k, 1); continue; }
    p.vy += 130 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6);
    ctx.fillStyle = p.col;
    ctx.fillRect((p.x - p.size / 2) * c, (p.y - p.size / 2) * c, p.size * c, p.size * c);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  for (let k = floats.length - 1; k >= 0; k--) {
    const f = floats[k];
    f.t += dt;
    if (f.t > 1.1) { floats.splice(k, 1); continue; }
    const pop = Math.min(1, f.t * 9);
    ctx.globalAlpha = f.t > 0.7 ? 1 - (f.t - 0.7) / 0.4 : 1;
    ctx.font = `900 ${c * 8 * f.big * (0.6 + 0.4 * pop)}px "Trebuchet MS","Segoe UI",system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = c * 1.8;
    ctx.strokeStyle = 'rgba(20,10,30,.85)';
    const y = (f.y - f.t * 9) * c;
    ctx.strokeText(f.text, f.x * c, y);
    ctx.fillStyle = f.col;
    ctx.fillText(f.text, f.x * c, y);
    ctx.globalAlpha = 1;
  }
}

function drawDied(i, time) {
  const c = cell;
  const x = Math.max(8, Math.min(W - 8, i % W)) * c;
  const y = Math.max(10, (i / W) | 0) * c;
  const r = c * (6 + Math.sin(time * 5) * 0.8);
  ctx.strokeStyle = '#ff5b6b';
  ctx.lineWidth = c * 1.1;
  ctx.setLineDash([c * 3, c * 2]);
  ctx.beginPath(); ctx.arc(x, y, r, time, time + 6.28); ctx.stroke();
  ctx.setLineDash([]);
}

/** opts: { setup, ghost, touching, died, time, dt } */
export function render(s, opts) {
  const { time, dt } = opts;
  paintCells(s);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  const cw = canvas.width;
  const ch = canvas.height;
  if (cam.zoom > 1.001 || cam.shake > 0.05) {
    const z = cam.zoom;
    const halfW = W / 2 / z;
    const halfH = H / 2 / z;
    const x = Math.max(halfW, Math.min(W - halfW, cam.x));
    const y = Math.max(halfH, Math.min(H - halfH, cam.y));
    const jx = (Math.random() - 0.5) * cam.shake * cell * 0.5;
    const jy = (Math.random() - 0.5) * cam.shake * cell * 0.5;
    ctx.fillStyle = '#120d20';
    ctx.fillRect(0, 0, cw, ch);
    ctx.setTransform(z, 0, 0, z, cw / 2 - x * cell * z + jx, ch / 2 - y * cell * z + jy);
  }
  ctx.drawImage(backdrop, 0, 0);
  if (opts.setup) drawNogo(s.level);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cells, 0, 0, cw, ch);
  for (const v of s.vaults) drawVault(v, s);
  glow();
  drawMatch(s, s.level, opts.setup, time);
  for (const t of opts.touching || []) drawTouch(t, time);
  if (opts.ghost) {
    const g = opts.ghost;
    if (g.land) {
      if (g.land.reach) drawReach(g.land.reach, time);
      drawLanding(g.land, time);
    }
    drawHeld(g, time);
    if (g.land) for (const t of g.land.touch) drawTouch(t, time);
  }
  if (opts.died >= 0) drawDied(opts.died, time);
  drawFx(dt);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (cam.flash > 0.01) { ctx.fillStyle = `rgba(255,236,190,${cam.flash})`; ctx.fillRect(0, 0, cw, ch); }
  cam.flash *= Math.exp(-dt * 7);
  cam.shake *= Math.exp(-dt * 6);
}

/** A small picture of a piece, for the tray. */
export function pieceIcon(kind) {
  const c = layer(30, 18);
  const g = c.getContext('2d');
  const p = PIECES[kind];
  const at = (x, y) => (p.r ? x * x + y * y <= p.r * p.r + p.r : Math.abs(x + 0.5) <= p.w / 2 && Math.abs(y + 0.5) <= p.h / 2);
  for (let y = -9; y < 9; y++) {
    for (let x = -15; x < 15; x++) {
      if (!at(x, y)) continue;
      colour(p.mat, 0, (x * 57 + y * 131 + x * y * 7) & 255, x + 40, y + 40, at(x, y - 1) ? p.mat : EMPTY, p.mat === STONE && at(x, y - 1) ? (at(x, y - 2) ? 2 : 1) : 0, 1000);
      g.fillStyle = `rgb(${lit[0] | 0},${lit[1] | 0},${lit[2] | 0})`;
      g.fillRect(x + 15, y + 9, 1, 1);
    }
  }
  return c;
}
