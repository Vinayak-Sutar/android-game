// What the player sees. Reads the world, never changes it.
//
// Two sheets of glass over the painted room: gl.js draws the world, the vaults
// and Flick; the one on top has the thin things (marks, rings, sparks, words)
// and takes the touches.

import { W, H, buildLevel } from './sim.js';
import { STONE, EMPTY, GAS, PIECES, pieceSize } from './materials.js';
import * as gl from './gl.js';
import * as fx from './fx.js';
import { pics } from './assets.js';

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
/** How many cells burn right now. */
export const burning = () => gl.burning.n;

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
  { id: 'bank', name: 'The Old Bank', from: 1, to: 8 },
  { id: 'ice', name: 'Frozen Tunnel', from: 9, to: 16 },
  { id: 'lab', name: "Alchemist's Lab", from: 17, to: 24 },
  { id: 'gold', name: 'Treasure Hall', from: 25, to: 32 },
  { id: 'boiler', name: 'Boiler Room', from: 33, to: 40 },
  { id: 'clock', name: 'Clock Tower', from: 41, to: 48 },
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

// Where his feet are across each picture, when not in the middle.
const STANCE = { 'flick-aim': 0.66, 'flick-throw': 0.52, 'flick-point': 0.42, 'flick-idea': 0.63 };
let thrown = { t: -9, dir: 1 };
let came = { id: 0, t: 0 };                    // when this level was first shown

function drawFlick(s, mood, time, aim, idea) {
  const f = feet(s.level);
  if (came.id !== s.level.id) came = { id: s.level.id, t: time };
  let dir = 1;
  let name = 'flick-idle';
  let y = 0;
  let squash = Math.sin(time * 3) * 0.018;
  let rot = 0;
  let x = 0;
  if (aim) {                                     // leaning back, wound up
    name = 'flick-aim';
    dir = Math.sign(aim.vx) || 1;
    const pull = Math.hypot(aim.vx, aim.vy) / 700;
    rot = -dir * 0.34 * pull;
    x = -(aim.vx / 700) * 3.2;
    squash = -0.12 * pull + Math.sin(time * 40) * 0.012 * pull;
  } else if (time - thrown.t < 0.42 && mood === 'run') {
    name = 'flick-throw';
    dir = thrown.dir;
    const t = (time - thrown.t) / 0.42;
    x = dir * 2.2 * Math.sin(Math.PI * t);
    y = -Math.sin(Math.PI * t) * 3.4;
    rot = dir * 0.2 * (1 - t);
  } else if (mood === 'run' && s.level.sparks && !s.sparks && s.embers.every((e) => e.rest) && !gl.burning.n) {
    name = 'flick-worry';                        // nothing left to throw, nothing burning
    x = Math.sin(time * 34) * 0.16;
  } else if (mood === 'run') {
    name = 'flick-lit';
    if (s.tick < 40 && !s.level.sparks) {                         // up, and down onto the cord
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
  if (mood === 'setup' && !aim) {
    const since = time - came.t;
    if (idea) name = 'flick-idea';
    else if (since < 2.6) {                      // here is the job
      name = 'flick-point';
      dir = f.x > W / 2 ? -1 : 1;
      if (since < 0.3) y = -Math.sin((Math.PI * since) / 0.3) * 5;
    }
  }
  const p = gl.sizeOf(name);
  const h = p.h * TALL * (1 + squash);
  const w = p.w * TALL * (1 - squash);
  const off = (0.5 - (STANCE[name] ?? 0.5)) * (p.w - 2 * p.side) * TALL * (1 - squash) * dir;
  gl.put(name, f.x + x + off, f.y + y - h / 2 + 0.4, w * dir, h, rot);
}

// --- the back of the room ---------------------------------------------------------------

// What hangs there: name, width in cells, turns a second, and if it needs a ledge to hang from.
const PROPS = {
  bank: [['d-chain', 6, 0, 1], ['d-chain', 5, 0, 1]],
  lab: [['d-shelf', 23, 0, 0]],
  gold: [['d-banner', 17, 0, 1]],
  boiler: [['d-cog', 20, 0.05, 0]],
  clock: [['d-gear', 32, 0.025, 0], ['d-cog', 18, -0.045, 0]],
};
const props = new Map();
/** Finds room for them, once a level: clear of everything, always the same place. */
function propsFor(level) {
  if (props.has(level.id)) return props.get(level.id);
  const { mat } = buildLevel(level);
  const list = [];
  const sum = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sum[(y + 1) * (W + 1) + x + 1] = (mat[y * W + x] === EMPTY ? 0 : 1) + sum[y * (W + 1) + x + 1] + sum[(y + 1) * (W + 1) + x] - sum[y * (W + 1) + x];
  const full = (x0, y0, x1, y1) => sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0];
  const f = feet(level);
  for (const [name, w, turns, hangs] of PROPS[worldOf(level.id).id] || []) {
    const p = gl.sizeOf(name);
    const h = Math.ceil((w * p.h) / p.w);
    let best = null;
    for (let y = hangs ? 1 : 14; y + h + 3 < H; y += hangs ? 1 : 3) {
      for (let x = 3; x + w + 3 < W; x += 3) {
        if (full(x - 2, y, x + w + 2, y + h + 2)) continue;
        if (hangs && full(x, y - 1, x + w, y) < w) continue;
        const cx = x + w / 2; const cy = y + h / 2;
        if (Math.hypot(cx - f.x, cy - f.y + 9) < 26 || list.some((q) => Math.hypot(q.x - cx, q.y - cy) < (q.w + w) * 0.62)) continue;
        const score = ((x * 37 + y * 11 + level.key * 53) % 97) - (hangs ? 0 : y * 0.6);
        if (!best || score > best.score) best = { name, x: cx, y: cy, w, h, turns, hangs, score };
      }
    }
    if (best) list.push(best);
  }
  props.set(level.id, list);
  return list;
}
function drawProps(level, time) {
  for (const q of propsFor(level)) {
    const sway = q.hangs ? Math.sin(time * 1.1 + q.x) * 0.035 : 0;
    gl.put(q.name, q.x - sway * q.h * 0.5, q.y, q.w, q.h, q.turns * time * 6.283 + sway, 0.33, 0.31, 0.43);
  }
}

// --- vaults ----------------------------------------------------------------------------

const face = (v) => Math.min(v.w, v.h);

function vaultBehind(v) {
  if (v.open) gl.put('vault-open', v.x + v.w / 2, v.y + v.h - face(v) / 2, face(v), face(v));
}

const hits = new WeakMap();                    // vault -> the last hit that was shown
function vaultFront(v, s) {
  if (v.open) return;
  const hurt = 1 - Math.max(0, v.hp) / v.max;
  const since = v.hit ? s.tick - v.hit : 99;
  if (v.hit && v.hit !== hits.get(v)) { hits.set(v, v.hit); fx.crack(v.x + v.w / 2, v.y + v.h / 2, face(v) * 1.2); }
  const jolt = Math.max(0, 1 - since / 16);
  const x = v.x + v.w / 2 + Math.sin(since * 2.1) * jolt * 0.9;
  const y = v.y + v.h / 2;
  const z = face(v) * (1 + jolt * 0.05);
  gl.put('vault', x, y, z, z, 0, 1 + jolt * 0.8);
  if (hurt > 0.02) gl.put('vault-hurt', x, y, z, z, 0, 1 + jolt * 0.8, 1, 1, Math.min(1, 0.35 + hurt));
}

// --- things to tap ------------------------------------------------------------------------

/** Where a gadget is tapped: its wheel, its body or its hinge. */
export function handle(g) {
  if (g.type === 'valve') return { x: g.x + 0.5, y: g.y + (g.up ? 9 : -9) };
  if (g.type === 'bellows') return { x: g.x - g.dir * 9, y: g.y };
  return { x: g.x + 0.5, y: g.y + 1.5 };
}

let turned = new Map();                        // gadget -> how it is drawn just now, easing to how it is
let shaken = { k: -1, t: -9 };
/** A gadget that cannot be used yet shakes its head. */
export function wiggle(k, time) { shaken = { k, t: time }; }

function drawGadgets(s, mood, time, dt) {
  s.gads.forEach((g, k) => {
    const want = g.type === 'valve' ? (g.on ? 1 : 0) : g.type === 'bellows' ? (g.on ? 1 : 0) : g.side;
    const was = turned.get(g) ?? want;
    const now = was + (want - was) * (1 - Math.exp(-dt * (g.type === 'bellows' && !g.on ? 6 : 16)));
    turned.set(g, now);
    const since = time - shaken.t;
    const no = shaken.k === k && since < 0.4 ? Math.sin(since * 46) * (0.4 - since) * 0.7 : 0;
    const at = handle(g);
    const ready = mood === 'run' && !(g.type === 'valve' && !g.left) && !(g.type === 'bellows' && (g.on || s.tick < g.t));
    const beat = ready ? 1 + 0.05 * Math.sin(time * 6 + k) : 1;
    const hot = ready ? 1.12 + 0.12 * Math.sin(time * 6 + k) : 1;
    if (g.type === 'valve') {
      const spent = g.left ? 1 : 0.55;
      // The painted elbow: its mouth is left of the picture's right edge.
      gl.put('g-pipe', g.x + 0.5 - 3.4, g.y + (g.up ? 4 : -4), 14.4, 12.5 * (g.up ? -1 : 1));
      gl.put('g-wheel', at.x, at.y, 12.5 * beat, 12.5 * beat, now * 2.6 + no + (g.on ? time * 0.6 : 0), hot * spent, spent, spent);
    } else if (g.type === 'bellows') {
      const w = 21;
      const shut = now > 0.5;
      const p = gl.sizeOf(shut ? 'g-bellows2' : 'g-bellows');
      const h = ((w * p.h) / p.w) * (shut ? 1.25 - 0.25 * now : 1 - 0.3 * now) * beat;
      gl.put(shut ? 'g-bellows2' : 'g-bellows', g.x - g.dir * (w / 2 - 1), at.y, w * g.dir, h, no * g.dir, hot);
    } else {
      gl.put('g-tray', at.x, at.y, (2 * g.half + 1) * 1.14, 4.4, Math.atan(0.5) * now + no * 0.5);
      gl.put('g-hinge', at.x, at.y, 8.4 * beat, 8.4 * beat, now * 1.4 + no, hot);
    }
  });
}

/** Is a thrown spark in front of a bellows that is ready to blow? */
export const inWind = (s) => s.gads.some((g) => g.type === 'bellows' && !g.on && s.tick >= g.t
  && s.embers.some((e) => !e.rest && Math.abs((e.y >> 8) - g.y) <= g.tall / 2 + 6 && ((e.x >> 8) - g.x) * g.dir > 0 && ((e.x >> 8) - g.x) * g.dir < g.reach));

let winds = [];
/** A gust, drawn as streaks that run ahead of it. */
export function puff(g) {
  gl.gust(g);
  fx.dust(g.x, g.y, g.dir);
  for (let k = 0; k < 16; k++) winds.push({ x: g.x, y: g.y + R(-g.tall / 2, g.tall / 2), dir: g.dir, to: g.reach * R(0.75, 1), t: -k * 0.018, len: R(7, 15), bend: R(-2, 2) });
}

function drawWinds(dt) {
  ctx.lineCap = 'round';
  winds = winds.filter((w) => {
    w.t += dt * 2.6;
    if (w.t <= 0) return true;
    const head = Math.min(1, w.t) * w.to;
    const tail = Math.max(0, head - w.len * (1 - Math.max(0, w.t - 1)));
    ctx.strokeStyle = `rgba(235,245,255,${0.55 * Math.max(0, 1 - Math.max(0, w.t - 0.6) / 0.7)})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(w.x + w.dir * tail, w.y);
    ctx.quadraticCurveTo(w.x + (w.dir * (head + tail)) / 2, w.y + w.bend, w.x + w.dir * head, w.y);
    ctx.stroke();
    return w.t < 1.3;
  });
}

// --- sparks Flick throws -------------------------------------------------------------------

let trail = [];                                // the last throw, left on the board to learn from
let watched = null;
export function forget() { trail = []; watched = null; turned = new Map(); }
export function threw(e, time) {
  const f = [e.x / 256, e.y / 256];
  thrown = { t: time, dir: Math.sign(e.vx) || 1 };
  fx.flash(f[0], f[1], 16);
  trail = [[e.x / 256, e.y / 256]]; watched = e;
}
export function scrape(e) { fx.flash(e.x, e.y, 11); for (let k = 0; k < 7; k++) spark(e.x, e.y, R(-45, 45), R(-55, 10), R(0.2, 0.5), k & 1 ? '#fff0b8' : '#ff9a3c', 0.8); }

function drawEmbers(s) {
  if (watched && s.embers.includes(watched) && !watched.rest) {
    const [x, y] = trail[trail.length - 1];
    if (trail.length < 90 && Math.hypot(watched.x / 256 - x, watched.y / 256 - y) > 3.4) trail.push([watched.x / 256, watched.y / 256]);
  } else watched = null;
  ctx.fillStyle = '#ffe3a6'; ctx.strokeStyle = 'rgba(24,10,44,.6)'; ctx.lineWidth = 0.7;
  trail.forEach(([x, y], k) => { ctx.globalAlpha = 0.75 - 0.35 * (k / trail.length); ctx.beginPath(); ctx.arc(x, y, 0.7, 0, 7); ctx.stroke(); ctx.fill(); });
  ctx.globalAlpha = 1;
  for (const e of s.embers) {
    if (!e.rest && Math.random() < 0.5) spark(e.x / 256, e.y / 256, R(-8, 8) - e.vx * 0.02, R(-8, 8) - e.vy * 0.02, R(0.15, 0.4), '#ffb648', 0.7);
  }
}

/** The first moment of the arc, and no more. Where it lands is the puzzle. */
function drawAim(s, a, time) {
  const f = feet(s.level);
  let x = s.level.match[0] + 0.5;
  let y = s.level.match[1] - 1500 / 256;
  let vy = a.vy;
  const pull = Math.hypot(a.vx, a.vy) / 700;
  ctx.fillStyle = '#fff3cf';
  for (let t = 1; t <= 18; t++) {
    vy += 14; x += a.vx / 256; y += vy / 256;
    if ((t + ((time * 14) | 0)) % 3) continue;
    ctx.globalAlpha = 1 - t / 24;
    ctx.beginPath(); ctx.arc(x, y, 1.15 - t * 0.03, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // How hard: a ring round Flick that fills.
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(20,8,44,.55)';
  ctx.beginPath(); ctx.arc(f.x, f.y - 9, 12, 0, 7); ctx.stroke();
  ctx.lineWidth = 1.4; ctx.strokeStyle = pull > 0.97 ? '#ff7a4a' : '#ffcb45';
  ctx.beginPath(); ctx.arc(f.x, f.y - 9, 12, -1.57, -1.57 + 6.283 * pull); ctx.stroke();
}

/** The throws left, as little flames over Flick's head. */
function drawLeft(s, mood) {
  if (!s.level.sparks || mood === 'won') return;
  const f = feet(s.level);
  const over = Math.min(f.y - 4, Math.max(25, gl.sizeOf('flick-idle').h * TALL + 4.5));     // clear of his hat
  for (let k = 0; k < s.level.sparks; k++) {
    const x = f.x + (k - (s.level.sparks - 1) / 2) * 5;
    const y = f.y - over;
    const lit = k < s.sparks;
    ctx.beginPath();
    ctx.moveTo(x, y - 3); ctx.quadraticCurveTo(x + 2.6, y, x, y + 2); ctx.quadraticCurveTo(x - 2.6, y, x, y - 3);
    ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(40,14,30,.8)'; ctx.stroke();
    ctx.fillStyle = lit ? '#ffb02e' : 'rgba(255,255,255,.16)'; ctx.fill();
  }
}

/** A bought hint with a moment to it: a gold ring closes on the spot, and then is the time. */
function drawMove(s, h, time) {
  const [, what, a, b, c] = h.move;
  let x; let y;
  if (what === 'drop') { x = b; y = c; drawHint(s, { kind: a, x, y, n: 0 }, time); } else if (what === 'tap') ({ x, y } = handle(s.gads[a])); else {
    const f = feet(s.level);
    x = f.x; y = f.y - 9;
    drawAim(s, { vx: a, vy: b }, time);
  }
  const near = h.run ? Math.max(0, Math.min(1, h.wait / 110)) : 0.5 + 0.2 * Math.sin(time * 3);
  const now = h.run && Math.abs(h.wait) < 16;
  ctx.lineWidth = 1.5; ctx.strokeStyle = now ? '#fff' : '#ffcb45';
  ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = `rgba(255,214,90,${1 - near * 0.7})`;
  ctx.beginPath(); ctx.arc(x, y, 9 + near * 26, 0, 7); ctx.stroke();
  if (h.n) {
    ctx.fillStyle = '#ffcb45'; ctx.beginPath(); ctx.arc(x - 8, y - 8, 3.8, 0, 7); ctx.fill();
    ctx.fillStyle = '#5a2503'; ctx.font = `900 5.4px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(String(h.n), x - 8, y - 6.1);
  }
  if (!now) return;
  ctx.font = `900 7px ${FONT}`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 2.4; ctx.strokeStyle = '#3a1020';
  const up = y > 24 ? y - 13 : y + 18;
  x = Math.max(15, Math.min(W - 15, x));
  ctx.strokeText('NOW', x, up); ctx.fillStyle = '#ffe08a'; ctx.fillText('NOW', x, up);
}

// --- what is in the hand ------------------------------------------------------------------

const HELD = { powder: [17, 21], oil: [14.7, 21], water: [14.7, 21], ice: [14, 14], wood: [34, 5.4], stone: [28, 7.4],
  gas: [14.7, 21], salt: [17, 21], copper: [34, 7.4], weight: [14, 11] };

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

/** The white glove, its fingertip at (x, y). */
function drawHand(x, y, size, a = 1) {
  const i = pics['ui-glove'];
  const h = (size * i.height) / i.width;
  ctx.globalAlpha = a;
  ctx.drawImage(i, x - size * 0.38, y, size, h);
  ctx.globalAlpha = 1;
}

/** Press, pull back, let go: shown on the open board until it is understood. */
function drawPullMe(time) {
  const t = (time % 2.6) / 2.6;
  const from = { x: 74, y: 96 };
  const k = t < 0.18 ? 0 : t < 0.6 ? ((t - 0.18) / 0.42) ** 0.8 : 1;
  const x = from.x - 34 * k;
  const y = from.y + 24 * k;
  const a = t < 0.08 ? t / 0.08 : t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.1) : 1;
  if (k > 0 && t < 0.72) {
    ctx.lineCap = 'round'; ctx.setLineDash([0.1, 3.4]); ctx.lineWidth = 1.7; ctx.strokeStyle = 'rgba(255,243,207,.8)';
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.strokeStyle = `rgba(255,215,110,${0.8 * a})`; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.stroke();
  drawHand(x, y, t > 0.12 && t < 0.72 ? 17 : 19, a);
}

/** Holding a piece or a throw slows time. An hourglass says so. */
let sand = 0;
function drawSand(on, time, dt) {
  sand += ((on ? 1 : 0) - sand) * (1 - Math.exp(-dt * 14));
  if (sand < 0.03) return;
  const i = pics['ui-glass'];
  ctx.save();
  ctx.translate(W / 2, 12);
  ctx.rotate(Math.sin(time * 3) * 0.14);
  ctx.scale(sand, sand);
  ctx.globalAlpha = 0.95 * sand;
  ctx.drawImage(i, -5.6, -5.6 * (i.height / i.width), 11.2, 11.2 * (i.height / i.width));
  ctx.restore();
}

/** Ripples around Flick: tap here. */
function drawTapMe(level, time, hand) {
  const f = feet(level);
  for (const o of [0, 0.5]) {
    const t = (time * 0.7 + o) % 1;
    ctx.strokeStyle = `rgba(255,215,110,${0.9 * (1 - t)})`;
    ctx.lineWidth = 0.9 * (1 - t) + 0.2;
    ctx.beginPath(); ctx.arc(f.x, f.y - 9, 9 + t * 7, 0, 7); ctx.stroke();
  }
  if (hand) drawHand(f.x + 2, f.y - 6 + Math.max(0, Math.sin(time * 5)) * 3, 17);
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
  fx.blast(e);
  cam.shake = Math.min(9, cam.shake + 1.2 + e.n / 34);
  cam.flash = Math.min(0.26, cam.flash + e.n / 900);
  for (let k = 0; k < 8 + e.n / 7; k++) {
    const a = R(0, 6.28);
    const v = R(20, 60 + e.reach * 4);
    spark(e.x, e.y, Math.cos(a) * v, Math.sin(a) * v - 20, R(0.25, 0.8), ['#fff3c0', '#ffc24a', '#ff7a30'][k % 3], R(0.5, 1.1));
  }
}

export function opened(e, v) {
  cam.shake = 13;
  cam.flash = 0.42;
  gl.burst(e.x, e.y, 26);
  fx.burstOpen(e);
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
  cam.shake = Math.min(9, cam.shake + (e.soft ? 0.8 : 4));
  for (let k = 0; k < 12; k++) spark(e.x + R(-7, 7), e.y, R(-40, 40), R(-30, -4), R(0.2, 0.5), '#cdbfe6', 1);
}
export function press(e) { rings.push({ x: e.x, y: e.y, r: 3, to: 22, t: 0, col: '130,255,160' }); }
export function fizz(i) { for (let k = 0; k < 2; k++) spark(i % W, (i / W) | 0, R(-30, 30), R(-70, -20), R(0.2, 0.5), k ? '#ffffff' : '#a8f0ff', 0.7); }

/** The bag or flask pops as it is let go. */
export function pop(p) {
  rings.push({ x: p.x, y: p.y, r: 4, to: 13, t: 0, col: '255,255,255' });
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.28; spark(p.x + Math.cos(a) * 6, p.y + Math.sin(a) * 6, Math.cos(a) * 30, Math.sin(a) * 30, 0.3, '#ffffff', 0.8); }
}

export const hiss = (i, time) => fx.hiss(i % W, (i / W) | 0, time);
export const pouring = fx.pour;
export function chips(i) { spark(i % W, (i / W) | 0, R(-40, 40), R(-60, 0), R(0.3, 0.7), '#a9aed8', 0.9); }

/** One counter, not a pile of them: a new number takes over from the last. */
export function count(text, x, y, col = '#fff', big = 1) {
  floats = [{ text, x: Math.max(14, Math.min(W - 14, x)), y, t: 0, col, big }];
}

export function clearFx() {
  sparks = []; rings = []; floats = []; doors = []; coins = []; winds = []; watched = null;
  fx.clear();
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

/** opts: { mode, ghost, aim, hints, tapMe, died, time, dt } */
export function render(s, opts) {
  const { time, dt, mode } = opts;
  aim();
  const g = opts.ghost;
  const hints = (opts.hints || []).filter((h) => !h.move);
  const cues = (opts.hints || []).filter((h) => h.move);
  gl.draw(s, {
    cam: org, per: org.per, time, dt, flow: opts.flow ?? dt, wall: worldOf(s.level.id).id,
    behind() { drawProps(s.level, time); fx.behind(s, time); for (const v of s.vaults) vaultBehind(v); },
    front() {
      fx.fire(s, opts.flow ?? dt);
      for (const v of s.vaults) vaultFront(v, s);
      drawGadgets(s, mode, time, dt);
      drawFlick(s, mode, time, opts.aim, opts.hints?.length);
      for (const e of s.embers) fx.comet(e, time);
      fx.air(opts.flow ?? dt);
      for (const h of hints) gl.put(`p-${h.kind}`, h.x, h.y, HELD[h.kind][0], HELD[h.kind][1], 0, 1, 1, 1, 0.55 + 0.2 * Math.sin(time * 4));
      if (g) drawHeld(g, time);
      flying(dt);
    },
  });

  const q = 1 / org.per;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(q, 0, 0, q, -org.x * q, -org.y * q);
  if (opts.tapMe) drawTapMe(s.level, time, opts.hand);
  if (opts.pullMe) drawPullMe(time);
  for (const h of hints) drawHint(s, h, time);
  drawLeft(s, mode);
  if (s.level.sparks) drawEmbers(s);
  for (const h of cues) drawMove(s, h, time);
  if (opts.aim) drawAim(s, opts.aim, time);
  drawWinds(dt);
  drawSand(opts.slowed, time, dt);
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
