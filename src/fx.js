// Painted effects: flames, blasts, splashes, puffs and light, all from the one
// sheet assets/fx.webp. They only show what the world is doing. Nothing here
// changes it. Everything is measured in cells and seconds.

import { W, H } from './sim.js';
import { OIL, WOOD, FIRE, WATER } from './materials.js';
import * as gl from './gl.js';

const R = (a, b) => a + Math.random() * (b - a);
const FLAMES = 15;
const MOST = 110;                              // flames on screen at once

let flames = [];
let blasts = [];
let bits = [];                                 // anything that swells, turns, drifts and fades
let falls = [];                                // liquids let go of, until they land

export function clear() { flames = []; blasts = []; bits = []; falls = []; }

/** Puts a painted thing in the air. from/to: its size at birth and at the end. */
function bit(name, x, y, o) {
  if (bits.length > 90) bits.shift();
  bits.push({ name, x, y, t: 0, life: 0.6, from: 6, to: 12, vx: 0, vy: 0, rot: 0, spin: 0, c: [1, 1, 1], a: 1, add: 0, late: 0, ...o });
}

const smoke = (x, y, size, col, a = 0.6, late = 0) => bit(`puff${(Math.random() * 9) | 0}`, x, y, {
  from: size * 0.45, to: size, life: R(0.7, 1.2), vx: R(-5, 5), vy: R(-16, -7), rot: R(-0.4, 0.4), spin: R(-0.5, 0.5), c: col, a, late,
});

export function blast(e) {
  const size = Math.min(62, 13 + e.reach * 2.7);
  if (blasts.length > 12) blasts.shift();
  blasts.push({ x: e.x, y: e.y, z: size, t: 0, rot: R(0, 6.28), life: 0.42 + size * 0.004 });
  bit(e.reach > 11 ? 'firering' : 'ring', e.x, e.y, { from: size * 0.4, to: size * 1.9, life: 0.38, rot: R(0, 6), add: 1, a: 0.9 });
  bit('sparks', e.x, e.y, { from: size * 0.5, to: size * 2.1, life: 0.5, rot: R(0, 6), add: 1 });
  for (let k = 0; k < Math.min(3, 1 + e.reach / 7); k++) smoke(e.x + R(-5, 5), e.y + R(-6, 2), size * R(0.45, 0.7), [0.34, 0.29, 0.36], 0.42, R(0.16, 0.34));
}

export function burstOpen(e) {
  blasts.push({ x: e.x, y: e.y, z: 74, t: 0, rot: 0, life: 0.7 });
  bit('star4', e.x, e.y, { from: 20, to: 110, life: 0.45, add: 1 });
  bit('firering', e.x, e.y, { from: 20, to: 130, life: 0.5, add: 1 });
  for (let k = 0; k < 7; k++) bit('star4', e.x + R(-22, 22), e.y + R(-26, 10), { from: 3, to: R(9, 16), life: R(0.35, 0.6), late: R(0.2, 1.5), add: 1, spin: 0.8 });
}

/** A hit that does not open the door still leaves its mark for a moment. */
export const crack = (x, y, size) => bit('bolt', x, y, { from: size * 0.7, to: size, life: 0.45, rot: R(0, 6), add: 1, a: 0.85 });
let hissed = 0;
export function hiss(x, y, time) {
  if (Math.abs(time - hissed) < 0.07) return;
  hissed = time;
  smoke(x, y, R(8, 13), [0.92, 0.96, 1], 0.7);
}
export const dust = (x, y, dir) => { for (let k = 0; k < 3; k++) bit(`puff${(Math.random() * 9) | 0}`, x + dir * R(1, 6), y + R(-3, 3), { from: 3, to: R(8, 13), life: R(0.4, 0.7), vx: dir * R(40, 90), vy: R(-6, 3), c: [0.95, 0.97, 1], a: 0.5 }); };
export const flash = (x, y, size) => bit('star4', x, y, { from: size * 0.4, to: size, life: 0.3, add: 1, spin: 1.5 });

/** A flask let go: watch its drops until the first of them stop, then splash. */
export function pour(id, kind) {
  if (kind === 'oil' || kind === 'water') falls.push({ id, col: kind === 'oil' ? [1, 0.63, 0.16] : [0.5, 0.8, 1], low: 0, from: -1, still: 0, age: 0 });
}
function watch(s, dt) {
  falls = falls.filter((f) => {
    let low = -1; let sum = 0; let n = 0;
    for (let i = W * H - 1; i >= 0 && n < 14; i--) {
      if (s.own[i] !== f.id || (s.mat[i] !== WATER && s.mat[i] !== OIL)) continue;
      if (low < 0) low = (i / W) | 0;
      sum += i % W; n++;
    }
    if (low < 0) { f.age += dt; return f.age < 0.5; }
    if (f.from < 0) f.from = low;
    f.still = low > f.low ? 0 : f.still + 1;
    f.low = Math.max(f.low, low);
    if (f.still < 2) return true;
    if (low - f.from < 4) return f.still < 20;
    const x = sum / n;
    const z = Math.min(24, 13 + (low - f.from) * 0.12);
    bit('crown', x, low - z * 0.3, { from: z * 0.55, to: z, life: 0.4, c: f.col, a: 0.95 });
    bit('drops', x, low - z * 0.5, { from: z * 0.4, to: z * 1.1, life: 0.5, vy: -14, c: f.col });
    return false;
  });
}

/** Flames stand on whatever burns, and let go of it as they rise. */
function kindle(s, dt) {
  const { at, n } = gl.burning;
  let want = Math.min(n * 3.4 * dt, MOST - flames.length);
  while (want > 0 && n) {
    if (want < 1 && Math.random() > want) break;
    want--;
    const i = at[(Math.random() * n) | 0];
    const m = s.mat[i];
    if (m === FIRE && Math.random() < 0.7) continue;     // loose fire: the fluid shows most of it
    // The top of whatever it is, not somewhere inside it.
    let j = i;
    for (let k = 0; k < 6 && j >= W && s.mat[j - W] === m; k++) j -= W;
    // A big fire burns tall, a cord only a little.
    const crowd = Math.min(1, n / 160);
    const big = m === OIL ? R(10, 15) + 9 * crowd * Math.random() : m === WOOD ? R(8, 14) + 4 * crowd : m === FIRE ? R(5.5, 9.5) : R(6, 9);
    flames.push({ x: (j % W) + 0.5 + R(-1, 1), y: ((j / W) | 0) + (m === OIL ? 3 : 1.8), k: (Math.random() * FLAMES) | 0, flip: Math.random() < 0.5 ? -1 : 1, t: 0, life: R(0.26, 0.5), z: big, lean: R(-0.16, 0.16) });
  }
}

/** Before the world: light behind an open vault. */
export function behind(s, time) {
  for (const v of s.vaults) {
    if (!v.open) continue;
    const z = Math.min(v.w, v.h) * 3.3 * (1 + 0.04 * Math.sin(time * 2));
    gl.put('rays', v.x + v.w / 2, v.y + v.h / 2, z, z, time * 0.25, 1, 1, 1, 0.8, 1);
    gl.put('rays', v.x + v.w / 2, v.y + v.h / 2, z * 0.8, z * 0.8, -time * 0.18, 1, 1, 1, 0.5, 1);
  }
}

/** After the world, before the vaults and Flick. */
export function fire(s, dt) {
  watch(s, dt);
  kindle(s, dt);
  flames = flames.filter((f) => {
    f.t += dt / f.life;
    if (f.t >= 1) return false;
    const p = gl.sizeOf(`flame${f.k}`);
    const grow = f.t < 0.3 ? 0.55 + (f.t / 0.3) * 0.45 : 1 - 0.35 * ((f.t - 0.3) / 0.7);
    const h = f.z * grow;
    const lift = f.t * f.t * f.z * 0.4;
    gl.put(`flame${f.k}`, f.x + f.lean * lift, f.y - lift - h / 2, (h * p.w * f.flip) / p.h, h, f.lean, 1, 1, 1, f.t > 0.55 ? 1 - (f.t - 0.55) / 0.45 : 1, 0.25);
    return true;
  });
}

const FRAMES = [0.05, 0.13, 0.24, 0.42, 0.62, 0.8, 1];
/** Over everything in the world. */
export function air(dt) {
  blasts = blasts.filter((b) => {
    b.t += dt / b.life;
    if (b.t >= 1) return false;
    const k = FRAMES.findIndex((q) => b.t < q);
    const z = b.z * (0.72 + 0.42 * (1 - (1 - b.t) ** 2));
    gl.put(`boom${k}`, b.x, b.y - b.t * 3, z, z, b.rot, 1, 1, 1, b.t > 0.8 ? (1 - b.t) / 0.2 : 1, k < 3 ? 0.35 : 0);
    return true;
  });
  bits = bits.filter((b) => {
    if (b.late > 0) { b.late -= dt; return true; }
    b.t += dt / b.life;
    if (b.t >= 1) return false;
    b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.spin * dt;
    const p = gl.sizeOf(b.name);
    const z = b.from + (b.to - b.from) * (1 - (1 - b.t) ** 2.4);
    gl.put(b.name, b.x, b.y, z, (z * p.h) / p.w, b.rot, b.c[0], b.c[1], b.c[2], b.a * (b.t < 0.35 ? 1 : 1 - (b.t - 0.35) / 0.65), b.add);
    return true;
  });
}

/** A thrown spark: a comet, head first. */
export function comet(e, time) {
  const x = e.x / 256; const y = e.y / 256;
  if (e.rest) {
    const z = (9 + Math.sin(time * 26)) * (e.rest / 50) + 2;
    gl.put('speck', x, y, z, z, time * 3, 1, 1, 1, 1, 0.4);
    return;
  }
  const v = Math.hypot(e.vx, e.vy);
  const go = Math.atan2(e.vy, e.vx);
  const w = 11 + Math.min(9, v / 70);
  const h = w * 0.72;
  const turn = go + 0.5;                       // painted flying up and to the right, by about this much
  const hx = w * 0.36; const hy = -h * 0.29;   // where its head is, from the middle
  const c = Math.cos(turn); const n = Math.sin(turn);
  gl.put('halo', x, y, 17, 17, 0, 1, 0.8, 0.6, 0.55, 1);
  gl.put('comet', x - (hx * c - hy * n), y - (hx * n + hy * c), w, h, turn, 1, 1, 1, 1, 0.3);
}
