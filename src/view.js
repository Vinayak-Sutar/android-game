// What the player sees. Reads the world, never changes it.
//
// Two sheets of glass over the painted room: gl.js draws the world, the vaults
// and Flick; the one on top has the thin things (marks, rings, sparks, words)
// and takes the touches.

import { W, H, buildLevel } from './sim.js';
import { STONE, EMPTY, GAS, PIECES, pieceSize } from './materials.js';
import * as gl from './gl.js';

const glass = document.getElementById('world');
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');

// Where the 120 x 180 board sits on the screen, in CSS pixels.
const box = { x: 0, y: 0, s: 3, vw: 1, vh: 1 };
let sharp = 2;                                 // canvas pixels per CSS pixel
const org = { x: 0, y: 0, per: 1 };            // set each frame from the camera

export const cam = { zoom: 1, x: W / 2, y: H / 2, shake: 0, flash: 0 };
let sparks = [];
let rings = [];
let floats = [];
let doors = [];
let coins = [];

export const setup = () => gl.setup(glass);

export function resize(x, y, s, vw, vh) {
  Object.assign(box, { x, y, s, vw, vh });
  sharp = Math.min(window.devicePixelRatio || 1, 2) * detail;
  for (const c of [glass, canvas]) {
    c.width = Math.round(vw * sharp); c.height = Math.round(vh * sharp);
    c.style.width = `${vw}px`; c.style.height = `${vh}px`;
  }
}

/** Slow phones get a softer picture instead of a slow game. */
let detail = 1;
let late = 0;
export function pace(dt) {
  late = dt > 0.024 ? late + 1 : Math.max(0, late - 0.5);
  if (late < 40 || detail < 0.6) return;
  late = 0;
  detail *= 0.8;
  resize(box.x, box.y, box.s, box.vw, box.vh);
}

/** A point on the screen, as a place on the board. */
export const toCell = (px, py) => ({ x: (px - box.x) / box.s, y: (py - box.y) / box.s, scale: 1 / box.s });

const R = (a, b) => a + Math.random() * (b - a);

// --- worlds ----------------------------------------------------------------------

export const WORLDS = [
  { id: 'bank', name: 'The Old Bank', from: 1, to: 6, tint: [1.0, 0.98, 1.12] },
  { id: 'ice', name: 'Frozen Tunnel', from: 7, to: 12, tint: [0.72, 1.05, 1.16] },
  { id: 'lab', name: "Alchemist's Lab", from: 13, to: 18, tint: [0.80, 1.12, 0.86] },
  { id: 'gold', name: 'Treasure Hall', from: 19, to: 24, tint: [1.3, 0.94, 1.02] },
];
export const worldOf = (id) => WORLDS.find((w) => id >= w.from && id <= w.to) || WORLDS[0];

// --- Flick ---------------------------------------------------------------------------

const TALL = 17 / 318;                         // cells per sheet pixel, standing
const ground = new Map();
/** The floor under the match, where Flick stands. */
export function feet(level) {
  if (!ground.has(level.id)) {
    const { mat } = buildLevel(level);
    let y = level.match[1];
    while (y < H - 1 && mat[y * W + level.match[0]] !== STONE) y++;
    ground.set(level.id, y);
  }
  return { x: Math.max(6, level.match[0]), y: ground.get(level.id) };
}

function drawFlick(s, mood, time) {
  const f = feet(s.level);
  let name = 'flick-idle';
  let y = 0;
  let squash = Math.sin(time * 3) * 0.018;
  let rot = 0;
  let x = 0;
  if (mood === 'run') {
    name = 'flick-lit';
    if (s.tick < 40) {                         // up, and down onto the cord
      const t = s.tick / 40;
      y = -Math.sin(Math.PI * t) * 9;
      squash = t < 0.12 ? -0.14 : t > 0.9 ? -0.12 : 0.1;
    } else { squash = Math.abs(Math.sin(time * 9)) * 0.05; rot = Math.sin(time * 9) * 0.04; }
  } else if (mood === 'won') {
    name = 'flick-win';
    const t = (time * 1.7) % 1;
    y = -Math.sin(Math.PI * t) * 7;
    squash = t < 0.1 || t > 0.93 ? -0.12 : 0.05;
  } else if (mood === 'lost') {
    name = 'flick-lost';
    rot = Math.sin(time * 1.6) * 0.06;
    x = Math.sin(time * 1.6) * 0.4;
  }
  const p = gl.sizeOf(name);
  const h = p.h * TALL * (1 + squash);
  const w = p.w * TALL * (1 - squash);
  gl.put(name, f.x + x, f.y + y - h / 2 + 0.4, w, h, rot);
}

// --- vaults ----------------------------------------------------------------------------

const face = (v) => Math.min(v.w, v.h);

function vaultBehind(v) {
  if (v.open) gl.put('vault-open', v.x + v.w / 2, v.y + v.h - face(v) / 2, face(v), face(v));
}

function vaultFront(v, s) {
  if (v.open) return;
  const hurt = 1 - Math.max(0, v.hp) / v.max;
  const since = v.hit ? s.tick - v.hit : 99;
  const jolt = Math.max(0, 1 - since / 16);
  const x = v.x + v.w / 2 + Math.sin(since * 2.1) * jolt * 0.9;
  const y = v.y + v.h / 2;
  const z = face(v) * (1 + jolt * 0.05);
  gl.put('vault', x, y, z, z, 0, 1 + jolt * 0.8);
  if (hurt > 0.02) gl.put('vault-hurt', x, y, z, z, 0, 1 + jolt * 0.8, 1, 1, Math.min(1, 0.35 + hurt));
}

// --- what is in the hand ------------------------------------------------------------------

const HELD = { powder: [17, 21], oil: [14.7, 21], water: [14.7, 21], ice: [14, 14], wood: [34, 5.4], stone: [28, 7.4],
  gas: [14.7, 21], salt: [17, 21], copper: [34, 5.8], weight: [14, 11] };

function drawHeld(g, time) {
  const [w, h] = HELD[g.kind];
  const loose = !!PIECES[g.kind].r;
  const y = loose ? g.y - 3 : g.y;
  const rot = loose ? Math.sin(time * 7) * 0.05 : 0;
  gl.put(`p-${g.kind}`, g.x + 0.8, y + 1.6, w, h, rot, 0, 0, 0, 0.28);
  if (g.at) gl.put(`p-${g.kind}`, g.x, y, w, h, rot); else gl.put(`p-${g.kind}`, g.x, y, w, h, rot, 1, 0.42, 0.45, 0.75);
}

// --- marks -----------------------------------------------------------------------------------

/**
 * Where a piece let go at (x, y) first meets something: straight down, or up
 * for gas. That is all the help there is. What happens next is the puzzle.
 */
function landing(s, kind, x, y) {
  const up = PIECES[kind].mat === GAS;
  const { w } = pieceSize(kind);
  const half = PIECES[kind].r ? 1 : w >> 1;
  let best = up ? 0 : H;
  for (let q = Math.max(0, x - half); q <= Math.min(W - 1, x + half); q++) {
    let k = y;
    while (k >= 0 && k < H && (s.mat[k * W + q] === EMPTY || s.mat[k * W + q] === GAS)) k += up ? -1 : 1;
    best = up ? Math.max(best, k + 1) : Math.min(best, k);
  }
  return best;
}

function drawShadow(s, kind, x, y, time, col = '255,255,255') {
  const to = landing(s, kind, x, y);
  const up = to < y;
  const half = HELD[kind][1] / 2;
  const wide = PIECES[kind].r ? 6 : HELD[kind][0] / 2;
  const dir = up ? -1 : 1;
  ctx.fillStyle = `rgba(${col},.8)`;
  for (let d = half + 1 + ((time * 9) % 4); d < Math.abs(to - y) - 1; d += 4) {
    ctx.globalAlpha = 0.25 + (0.5 * d) / Math.max(1, Math.abs(to - y));
    ctx.beginPath(); ctx.arc(x + 0.5, y + d * dir, 0.6, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(10,4,30,.5)';
  ctx.beginPath(); ctx.ellipse(x + 0.5, to, wide, 1.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = `rgba(${col},.9)`; ctx.lineWidth = 0.5; ctx.stroke();
}

/** A bought hint: this piece, let go here. */
function drawHint(s, h, time) {
  drawShadow(s, h.kind, h.x, h.y, time, '255,214,90');
  const [w, t] = HELD[h.kind];
  ctx.strokeStyle = 'rgba(255,214,90,.95)'; ctx.lineWidth = 0.8;
  ctx.setLineDash([2.4, 1.6]); ctx.lineDashOffset = -time * 5;
  ctx.beginPath(); ctx.roundRect(h.x - w / 2 - 1.5, h.y - t / 2 - 1.5, w + 3, t + 3, 3); ctx.stroke();
  ctx.setLineDash([]);
  if (!h.n) return;
  ctx.fillStyle = '#ffcb45';
  ctx.beginPath(); ctx.arc(h.x - w / 2 - 1, h.y - t / 2 - 1, 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#5a2503'; ctx.font = `900 5px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText(String(h.n), h.x - w / 2 - 1, h.y - t / 2 + 0.8);
}

/** Ripples around Flick: tap here. */
function drawTapMe(level, time) {
  const f = feet(level);
  for (const o of [0, 0.5]) {
    const t = (time * 0.7 + o) % 1;
    ctx.strokeStyle = `rgba(255,215,110,${0.9 * (1 - t)})`;
    ctx.lineWidth = 0.9 * (1 - t) + 0.2;
    ctx.beginPath(); ctx.arc(f.x, f.y - 9, 9 + t * 7, 0, 7); ctx.stroke();
  }
}

function drawDied(i, time) {
  const x = Math.max(8, Math.min(W - 8, i % W));
  const y = Math.max(10, (i / W) | 0);
  const p = Math.sin(time * 5) * 0.6;
  ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(60,8,20,.8)';
  ctx.beginPath(); ctx.arc(x, y, 6 + p, 0, 7); ctx.stroke();
  ctx.lineWidth = 1.1; ctx.strokeStyle = '#ff6272';
  ctx.stroke();
}

// --- effects ------------------------------------------------------------------------------------

function spark(x, y, vx, vy, life, col, size = 1) {
  if (sparks.length > 420) sparks.shift();
  sparks.push({ x, y, vx, vy, life, max: life, col, size });
}

export function boom(e) {
  gl.burst(e.x, e.y, e.reach * 1.5);
  rings.push({ x: e.x, y: e.y, r: 2, to: e.reach * 2.1, t: 0 });
  cam.shake = Math.min(9, cam.shake + 1.2 + e.n / 34);
  cam.flash = Math.min(0.4, cam.flash + e.n / 700);
  for (let k = 0; k < 8 + e.n / 7; k++) {
    const a = R(0, 6.28);
    const v = R(20, 60 + e.reach * 4);
    spark(e.x, e.y, Math.cos(a) * v, Math.sin(a) * v - 20, R(0.25, 0.8), ['#fff3c0', '#ffc24a', '#ff7a30'][k % 3], R(0.5, 1.1));
  }
}

export function opened(e, v) {
  cam.shake = 13;
  cam.flash = 0.7;
  gl.burst(e.x, e.y, 26);
  rings.push({ x: e.x, y: e.y, r: 4, to: 70, t: 0 }, { x: e.x, y: e.y, r: 2, to: 46, t: -0.08 });
  // The door comes off, straight at the player.
  doors.push({ x: e.x, y: e.y, vx: e.x > W / 2 ? -16 : 16, vy: -62, rot: 0, z: face(v) * 0.76, t: 0 });
  for (let k = 0; k < 22; k++) coins.push({ x: e.x + R(-6, 6), y: e.y, vx: R(-58, 58), vy: R(-150, -60), rot: R(0, 6), z: R(5, 9.5), f: R(0, 4), t: 0 });
  for (let k = 0; k < 70; k++) {
    const a = R(-3.0, -0.14);
    const s = R(40, 170);
    spark(e.x + R(-8, 8), e.y, Math.cos(a) * s, Math.sin(a) * s, R(0.6, 1.6), ['#fff7cf', '#ffd84d', '#ffb52e'][k % 3], R(0.5, 1.2));
  }
}

export function smash(e) {
  cam.shake = Math.min(9, cam.shake + 3.5);
  for (let k = 0; k < Math.min(70, e.cells.length); k++) {
    const i = e.cells[(k * 7) % e.cells.length];
    spark(i % W, (i / W) | 0, R(-55, 55), R(-60, 30), R(0.3, 0.9), ['#ffffff', '#bfeaff', '#8fd3ff'][k % 3], R(0.6, 1.3));
  }
}
export function thud(e) {
  cam.shake = Math.min(9, cam.shake + 4);
  for (let k = 0; k < 12; k++) spark(e.x + R(-7, 7), e.y, R(-40, 40), R(-30, -4), R(0.2, 0.5), '#cdbfe6', 1);
}
export function press(e) { rings.push({ x: e.x, y: e.y, r: 3, to: 22, t: 0, col: '130,255,160' }); }
export function fizz(i) { for (let k = 0; k < 2; k++) spark(i % W, (i / W) | 0, R(-30, 30), R(-70, -20), R(0.2, 0.5), k ? '#ffffff' : '#a8f0ff', 0.7); }

/** The bag or flask pops as it is let go. */
export function pop(p) {
  rings.push({ x: p.x, y: p.y, r: 4, to: 13, t: 0, col: '255,255,255' });
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.28; spark(p.x + Math.cos(a) * 6, p.y + Math.sin(a) * 6, Math.cos(a) * 30, Math.sin(a) * 30, 0.3, '#ffffff', 0.8); }
}

export function chips(i) { spark(i % W, (i / W) | 0, R(-40, 40), R(-60, 0), R(0.3, 0.7), '#a9aed8', 0.9); }

/** One counter, not a pile of them: a new number takes over from the last. */
export function count(text, x, y, col = '#fff', big = 1) {
  floats = [{ text, x: Math.max(14, Math.min(W - 14, x)), y, t: 0, col, big }];
}

export function clearFx() {
  sparks = []; rings = []; floats = []; doors = []; coins = [];
  cam.shake = 0; cam.flash = 0;
  gl.calm();
}

const turn = (f) => ['coin1', 'coin2', 'coin3', 'coin2'][Math.floor(f) & 3];

function flying(dt) {
  for (const list of [doors, coins]) {
    for (let k = list.length - 1; k >= 0; k--) {
      const d = list[k];
      d.t += dt; d.vy += 170 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y > H + 70) list.splice(k, 1);
    }
  }
  for (const c of coins) {
    c.f += dt * 11; c.rot += dt * 2;
    const p = gl.sizeOf(turn(c.f));
    gl.put(turn(c.f), c.x, c.y, (c.z * p.w) / p.h, c.z, c.rot);
  }
  for (const d of doors) {
    d.rot += dt * 3.4;
    const z = d.z * (1 + d.t * 1.7);
    gl.put('vault-door', d.x, d.y, z, z, d.rot);
  }
}

function drawFx(dt) {
  ctx.globalCompositeOperation = 'lighter';
  for (let k = rings.length - 1; k >= 0; k--) {
    const q = rings[k];
    q.t += dt * 2.6;
    if (q.t >= 1) { rings.splice(k, 1); continue; }
    if (q.t < 0) continue;
    const r = q.r + (q.to - q.r) * (1 - (1 - q.t) ** 3);
    ctx.strokeStyle = `rgba(${q.col || '255,214,140'},${0.7 * (1 - q.t)})`;
    ctx.lineWidth = 2.8 * (1 - q.t) + 0.3;
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.stroke();
  }
  ctx.lineCap = 'round';
  for (let k = sparks.length - 1; k >= 0; k--) {
    const p = sparks[k];
    p.life -= dt;
    if (p.life <= 0) { sparks.splice(k, 1); continue; }
    p.vy += 130 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6);
    ctx.strokeStyle = p.col;
    ctx.lineWidth = p.size * (0.4 + (0.6 * p.life) / p.max);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  for (let k = floats.length - 1; k >= 0; k--) {
    const f = floats[k];
    f.t += dt;
    if (f.t > 1.1) { floats.splice(k, 1); continue; }
    const grow = f.t < 0.12 ? 0.5 + (f.t / 0.12) * 0.75 : 1 + 0.25 * Math.max(0, 1 - (f.t - 0.12) * 8);
    ctx.globalAlpha = f.t > 0.7 ? 1 - (f.t - 0.7) / 0.4 : 1;
    ctx.font = `900 ${11 * f.big * grow}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.lineWidth = 3; ctx.strokeStyle = '#3a1020';
    const y = f.y - f.t * 9;
    ctx.strokeText(f.text, f.x, y + 0.6);
    ctx.fillStyle = f.col;
    ctx.fillText(f.text, f.x, y);
    ctx.globalAlpha = 1;
  }
}
const FONT = '"Trebuchet MS","Segoe UI",Roboto,system-ui,sans-serif';

// --- one frame ------------------------------------------------------------------------------------

function aim() {
  const z = cam.zoom;
  const hw = box.vw / 2 / box.s;
  const hh = box.vh / 2 / box.s;
  const homeX = hw - box.x / box.s;
  const homeY = hh - box.y / box.s;
  const k = Math.min(1, Math.max(0, (z - 1) * 2.2));
  let x = homeX + (cam.x - homeX) * k;
  const y = homeY + (cam.y - homeY) * k;
  if (hw / z < W / 2) x = Math.max(hw / z, Math.min(W - hw / z, x));
  const j = cam.shake * 0.32;
  org.per = 1 / (box.s * z * sharp);
  org.x = x - hw / z + (Math.random() - 0.5) * j;
  org.y = y - hh / z + (Math.random() - 0.5) * j;
}

/** opts: { mode, ghost, hints, tapMe, died, time, dt } */
export function render(s, opts) {
  const { time, dt, mode } = opts;
  aim();
  const g = opts.ghost;
  const hints = opts.hints || [];
  gl.draw(s, {
    cam: org, per: org.per, time, dt, tint: worldOf(s.level.id).tint,
    behind() { for (const v of s.vaults) vaultBehind(v); },
    front() {
      for (const v of s.vaults) vaultFront(v, s);
      drawFlick(s, mode, time);
      for (const h of hints) gl.put(`p-${h.kind}`, h.x, h.y, HELD[h.kind][0], HELD[h.kind][1], 0, 1, 1, 1, 0.55 + 0.2 * Math.sin(time * 4));
      if (g) drawHeld(g, time);
      flying(dt);
    },
  });

  const q = 1 / org.per;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(q, 0, 0, q, -org.x * q, -org.y * q);
  if (opts.tapMe) drawTapMe(s.level, time);
  for (const h of hints) drawHint(s, h, time);
  if (g && g.at) drawShadow(s, g.kind, g.at.x, g.at.y, time);
  if (opts.died >= 0) drawDied(opts.died, time);
  drawFx(dt);
  if (cam.flash > 0.01) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgba(255,236,190,${cam.flash})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  cam.flash *= Math.exp(-dt * 7);
  cam.shake *= Math.exp(-dt * 6);
}
