// THE PIXEL WORLD. A grid of cells, each one a material, stepped 60 times a
// second. No drawing and no browser here, so tools/ can run it in Node.
//
// The same level with the same pieces must always end the same way: a player
// who fails has to be able to trust that it was their setup. So: whole numbers
// only, one seeded random source, and nothing that depends on the clock.

import {
  EMPTY, STONE, WOOD, OIL, WATER, ICE, POWDER, FIRE, STEAM, SMOKE, GOLD, VAULT, FUSE, SCRAP, IRON,
  GAS, SALT, COPPER, GLASS, HEAVY, GATE, PLATE, KINDS, PIECES, eachPieceCell,
} from './materials.js';

export const W = 120;
export const H = 180;
export const SNAP = 3;              // pieces land on this grid
export const MATCH_AT = 40;         // ticks between the tap and the flame
const MATCH_UNTIL = 130;
const TIME_LIMIT = 60 * 30;
const MAX_FLY = 2600;
const LIVE_LIMIT = 60 * 80;         // levels with something to do while it burns
const PUFF = 24;                    // ticks a bellows blows
const REST = 16;                    // ticks before it can blow again

// Chance out of 256, each tick, that heat next to a material sets it off.
const CATCH = new Uint8Array(KINDS);
CATCH[OIL] = 70; CATCH[WOOD] = 16; CATCH[FUSE] = 40; CATCH[POWDER] = 255; CATCH[ICE] = 26;
CATCH[GAS] = 150; CATCH[COPPER] = 120;
const HOT = 100;                    // how long copper stays hot
const DAMP = 40;                    // how long a cord stays wet once the water has gone

const table = (...list) => { const t = new Uint8Array(KINDS); for (const m of list) t[m] = 1; return t; };
/** Never moves or changes by itself. (Blocks are moved as a whole, see dropBlocks.) */
const STILL = table(EMPTY, STONE, ICE, VAULT, IRON, GLASS, HEAVY, GATE, PLATE);
const RIGID = table(STONE, WOOD, ICE, COPPER, HEAVY);
/** Solids that go down through liquid. Wood and ice float. */
const SINKER = table(STONE, COPPER, HEAVY);
const LOOSE = table(POWDER, OIL, WATER, GAS, SALT);
const NOBODY = 255;                 // `own` of the level's liquid once a piece has pushed it about

// Blast directions, as whole numbers so every phone rounds them alike.
const RAYS = 72;
const RX = new Int32Array(RAYS);
const RY = new Int32Array(RAYS);
for (let k = 0; k < RAYS; k++) {
  RX[k] = Math.round(Math.cos((k * 2 * Math.PI) / RAYS) * 1024);
  RY[k] = Math.round(Math.sin((k * 2 * Math.PI) / RAYS) * 1024);
}

function isqrt(n) {
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

/** The cells of a tray leaning down towards `side`. */
export function tiltCells(g, side) {
  const out = [];
  for (let k = -g.half; k <= g.half; k++) {
    for (let q = 0; q < 3; q++) {
      const y = g.y + q + Math.round((k * side) / 2);
      const x = g.x + k;
      if (x >= 0 && x < W && y >= 0 && y < H) out.push(y * W + x);
    }
  }
  return out;
}

/** Draws a level's own scenery into a fresh grid. */
export function buildLevel(level) {
  const mat = new Uint8Array(W * H);
  const aux = new Uint8Array(W * H);
  const own = new Uint8Array(W * H);
  const vaults = [];
  const plates = [];
  const blocks = [];
  const gads = [];
  const put = (m, x, y, a = 0, o = 0) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    mat[y * W + x] = m; aux[y * W + x] = a; own[y * W + x] = o;
  };
  const b = {
    rect(m, x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(m, x + i, y + j); },
    /** A band of `t` cells from one point to another, for slopes and cords. */
    line(m, x0, y0, x1, y1, t = 2) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
      for (let k = 0; k <= n; k++) {
        const x = Math.round(x0 + ((x1 - x0) * k) / n);
        const y = Math.round(y0 + ((y1 - y0) * k) / n);
        for (let q = 0; q < t; q++) put(m, steep ? x + q : x, steep ? y : y + q);
      }
    },
    fuse(...pts) { for (let k = 1; k < pts.length; k++) b.line(FUSE, ...pts[k - 1], ...pts[k], 2); },
    vault(x, y, w, h, hp = 120) {
      const id = vaults.length;
      vaults.push({ x, y, w, h, hp, max: hp, open: false });
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const wall = i < 3 || j < 3 || i >= w - 3 || j >= h - 3;
          put(wall ? VAULT : GOLD, x + i, y + j, wall ? id : 0);
        }
      }
    },
  };
  /** A loose block: falls when what is under it goes. `hang`: a cord above holds it up. */
  b.block = (m, x, y, w, h, hang = false) => {
    const id = 100 + blocks.length;
    blocks.push({ id, hang });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(m, x + i, y + j, 0, id);
  };
  /** A plate in the floor, and the gate that opens when something lies on it. */
  b.plate = (x, y, w, gate) => {
    const id = plates.length;
    plates.push({ x, y, w, gate, on: false, t: 0 });
    for (let j = 0; j < 2; j++) for (let i = 0; i < w; i++) put(PLATE, x + i, y + j, id);
    for (let j = 0; j < gate[3]; j++) for (let i = 0; i < gate[2]; i++) put(GATE, gate[0] + i, gate[1] + j, id);
  };
  // --- things to tap while it burns ---
  /** A tap in a pipe. (x, y) is the middle of its mouth; gas pipes point up. */
  b.valve = (x, y, m, left, rate = 2) => {
    const up = m === GAS;
    for (let j = 0; j < 6; j++) for (let i = -4; i <= 4; i++) put(IRON, x + i, up ? y + 1 + j : y - 1 - j);
    gads.push({ type: 'valve', x, y, mat: m, left, full: left, rate, up, on: false, t: 0 });
  };
  /** Bellows with the nozzle at (x, y), blowing left (-1) or right (1). */
  b.bellows = (x, y, dir, reach = 36, tall = 13) => { gads.push({ type: 'bellows', x, y, dir, reach, tall, on: false, t: 0 }); };
  /** A tray on a hinge at (x, y): sends whatever lands on it down one side, or the other. */
  b.tilt = (x, y, half = 13, side = 1) => {
    const g = { type: 'tilt', x, y, half, side, on: false, t: 0 };
    for (const i of tiltCells(g, side)) mat[i] = IRON;
    gads.push(g);
  };
  level.draw(b);
  return { mat, aux, own, vaults, plates, blocks, gads };
}

const isEmpty = (m) => m === EMPTY;

/**
 * The cells a piece would fill here, or null if it does not fit. Forgiving on
 * purpose: a piece may overlap scenery a little and is trimmed to the free
 * space around its centre. It never reaches through a wall, because only
 * cells joined to the centre count.
 */
export function pieceCells(mat, level, kind, cx, cy, free = isEmpty) {
  if (cx < 0 || cy < 0 || cx >= W || cy >= H || !free(mat[cy * W + cx])) return null;
  const want = new Set();
  let total = 0;
  let banned = false;
  eachPieceCell(kind, cx, cy, (x, y) => {
    total++;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    for (const z of level.nogo || []) {
      if (x >= z[0] && y >= z[1] && x < z[0] + z[2] && y < z[1] + z[3]) banned = true;
    }
    if (free(mat[y * W + x])) want.add(y * W + x);
  });
  const c = cy * W + cx;
  if (banned || !want.has(c)) return null;
  const out = [c];
  want.delete(c);
  for (let h = 0; h < out.length; h++) {
    const i = out[h];
    const x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (want.delete(j)) out.push(j);
    }
  }
  return out.length * 100 >= total * 60 ? out : null;
}

/**
 * pieces: [{ kind, x, y }], placed in order. One that does not fit is skipped.
 *
 * Everything drops, pours and comes to rest before anything is lit, so what
 * the player sees on the board is what the match will find. Each piece settles
 * before the next is added. With `live`, the last one is left in the air for
 * the caller to pour with pourStep().
 */
export function createSim(level, pieces = [], { live = false } = {}) {
  const { mat, aux, own, vaults, plates, blocks, gads } = buildLevel(level);
  const s = {
    level, mat, aux, own, vaults, plates, blocks,
    gads,                    // valves, bellows and trays, in the order the level made them
    embers: [],              // sparks Flick has thrown: x, y, vx, vy in 256ths of a cell
    sparks: level.sparks || 0,
    limit: gads.length || level.sparks || level.live ? LIVE_LIMIT : TIME_LIMIT,
    soak: null,              // when each cord cell will be dry again
    bodies: null,            // everything rigid that can fall, gathered when the run starts
    slow: mat.includes(SALT) || plates.length > 0 || blocks.length > 0 || pieces.some((p) => p.kind === 'salt'),
    busy: 0,                 // things on their way down this tick
    shade: new Uint8Array(W * H),
    stamp: new Uint8Array(W * H),
    seed: 0x2f6e2b1 ^ ((level.key ?? level.id) * 7919),
    tick: 0,
    state: 'run',            // run | won | lost
    wonAt: 0,
    quiet: 0,                // ticks since anything was hot
    heat: 0,                 // hot cells this tick
    booms: 0,
    doused: 0,
    hurt: 0,                 // damage done to vaults so far
    lastHot: -1,             // where the last flame was, to show where it died
    events: [],              // for the view and sound; the owner empties it
    // Cells thrown through the air by a blast.
    fly: 0,
    fx: new Int32Array(MAX_FLY), fy: new Int32Array(MAX_FLY),
    fvx: new Int32Array(MAX_FLY), fvy: new Int32Array(MAX_FLY),
    fm: new Uint8Array(MAX_FLY), fa: new Uint8Array(MAX_FLY), fs: new Uint8Array(MAX_FLY),
    q: new Int32Array(W * H),
    // Setting up: whose cell is it (0 = the level's own, 1 up = piece number,
    // 100 up = a loose block, 255 = level liquid that a piece pushed about),
    // and the part of the board that may still be moving.
    box: [W, H, -1, -1],
    pass: 0,
    solid: null,             // cells of a plank, slab or block still dropping
    still: true,
  };
  for (let i = 0; i < s.shade.length; i++) s.shade[i] = rnd(s) & 255;
  pieces.forEach((p, k) => {
    addPiece(s, p, k + 1);
    if (!live || k < pieces.length - 1) settle(s);
  });
  return s;
}

/** Puts a piece in the world, not yet settled. False if it does not fit. */
export function addPiece(s, p, id) {
  const cells = pieceCells(s.mat, s.level, p.kind, p.x, p.y);
  if (!cells) return false;
  const { box } = s;
  for (const i of cells) {
    const x = i % W;
    const y = (i / W) | 0;
    s.mat[i] = PIECES[p.kind].mat; s.own[i] = id;
    if (x < box[0]) box[0] = x;
    if (y < box[1]) box[1] = y;
    if (x > box[2]) box[2] = x;
    if (y > box[3]) box[3] = y;
  }
  // Lowest first, so the block can be moved down one cell at a time.
  s.solid = PIECES[p.kind].r ? null : cells.slice().sort((a, b) => b - a);
  s.pass = 0;
  s.still = false;
  if (p.kind === 'salt') s.slow = true;
  return true;
}

/** A copy to try a piece in, or to light, without touching the original. Not for one mid-run. */
export function fork(s) {
  return { ...s, vaults: s.vaults.map((v) => ({ ...v })), plates: s.plates.map((v) => ({ ...v })), gads: s.gads.map((v) => ({ ...v })), embers: s.embers.map((v) => ({ ...v })), stamp: s.stamp.slice(), mat: s.mat.slice(), aux: s.aux.slice(), shade: s.shade.slice(), own: s.own.slice(), box: s.box.slice(), solid: s.solid && s.solid.slice(), events: [] };
}

function pourSwap(s, a, b) {
  for (const g of [s.mat, s.aux, s.shade, s.own]) { const t = g[a]; g[a] = g[b]; g[b] = t; }
  if (!s.own[a] && LOOSE[s.mat[a]]) s.own[a] = NOBODY;
  if (!s.own[b] && LOOSE[s.mat[b]]) s.own[b] = NOBODY;
}

/** Moves a solid piece down one cell, all of it or none. Stone sinks, wood and ice float. */
function dropSolid(s) {
  const { mat, own, solid, box } = s;
  const id = own[solid[0]];
  const m = mat[solid[0]];
  for (const i of solid) {
    const d = i + W;
    if (d >= W * H) { s.solid = null; return false; }
    if (own[d] === id || mat[d] === EMPTY || mat[d] === GAS || (SINKER[m] && (mat[d] === WATER || mat[d] === OIL))) continue;
    s.solid = null;
    return false;
  }
  for (let k = 0; k < solid.length; k++) {
    pourSwap(s, solid[k], solid[k] + W);
    solid[k] += W;
  }
  box[1] = Math.min(box[1], ((solid.at(-1) / W) | 0) - 1);
  box[3] = Math.max(box[3], (solid[0] / W) | 0);
  return true;
}

/**
 * One moment of settling. Only the player's own pieces move; the level's
 * tanks wait for the match. No chance involved. False once at rest.
 */
export function pourStep(s) {
  if (s.still) return false;
  const { mat, own } = s;
  let moved = s.solid ? dropSolid(s) : false;
  const [x0, y0, x1, y1] = s.box;
  const next = [W, H, -1, -1];
  const ltr = s.pass++ & 1;
  // Grain and liquid from the bottom up, then gas from the top down, so that
  // nothing moves twice in one go.
  for (let n = 0, all = y1 - y0 + 1; n < all * 2; n++) {
    const up = n >= all;
    const y = up ? y0 + n - all : y1 - n;
    for (let c = x0; c <= x1; c++) {
      const x = ltr ? c : x0 + x1 - c;
      const i = y * W + x;
      const m = mat[i];
      if (!own[i] || !LOOSE[m] || (m === GAS) !== up) continue;
      if (up && y === 0) { mat[i] = EMPTY; own[i] = 0; moved = true; continue; }   // gone with the wind
      const to = pourTo(mat, i, x, y, m, ltr ? 1 : -1);
      if (to !== i) { pourSwap(s, i, to); moved = true; }
      const tx = to % W;
      const ty = (to / W) | 0;
      // Both ends count: whatever was pushed aside is now where this came from.
      if (Math.min(x, tx) < next[0]) next[0] = Math.min(x, tx);
      if (Math.max(x, tx) > next[2]) next[2] = Math.max(x, tx);
      if (Math.min(y, ty) < next[1]) next[1] = Math.min(y, ty);
      if (Math.max(y, ty) > next[3]) next[3] = Math.max(y, ty);
    }
  }
  // While a solid is dropping it may push liquid about anywhere it has been.
  if (!s.solid) s.box = next;
  if (!moved || s.pass > 900) s.still = true;
  return !s.still;
}

// What each loose material can move down through (gas: up through).
const SINKS = new Uint8Array(KINDS * KINDS);
for (const m of [POWDER, SALT, OIL, WATER]) SINKS[m * KINDS + EMPTY] = SINKS[m * KINDS + GAS] = 1;
for (const m of [POWDER, SALT]) SINKS[m * KINDS + OIL] = SINKS[m * KINDS + WATER] = 1;
SINKS[WATER * KINDS + OIL] = 1;
for (const m of [EMPTY, OIL, WATER]) SINKS[GAS * KINDS + m] = 1;

function pourTo(mat, i, x, y, m, side) {
  if (m !== GAS && y === H - 1) return i;
  const d = m === GAS ? i - W : i + W;
  const sink = m * KINDS;
  if (SINKS[sink + mat[d]]) return d;
  const free1 = x + side >= 0 && x + side < W && mat[i + side] === EMPTY;
  const free2 = x - side >= 0 && x - side < W && mat[i - side] === EMPTY;
  if (free1 && mat[d + side] === EMPTY) return d + side;
  if (free2 && mat[d - side] === EMPTY) return d - side;
  if (m === POWDER || m === SALT || (m !== WATER && !free1 && !free2)) return i;
  // A liquid runs along the surface to the nearest place it can go down.
  let best = 0;
  for (let o = side, n = 0; n < 2; n++, o = -o) {
    for (let k = 1; k < W; k++) {
      const nx = x + o * k;
      if (nx < 0 || nx >= W || (mat[i + o * k] !== EMPTY && !(m === WATER && mat[i + o * k] === OIL))) break;
      if (SINKS[sink + mat[d + o * k]]) { if (!best || k < Math.abs(best)) best = o * k; break; }
    }
  }
  return best ? i + Math.sign(best) * Math.min(7, Math.abs(best)) : i;
}

export function settle(s) { while (pourStep(s)); return s; }

function rnd(s) {
  let r = s.seed;
  r ^= r << 13; r ^= r >>> 17; r ^= r << 5;
  s.seed = r;
  return r >>> 0;
}

function wet(s, i) {
  const { mat } = s;
  const x = i % W;
  return (x > 0 && mat[i - 1] === WATER) || (x < W - 1 && mat[i + 1] === WATER)
    || (i >= W && mat[i - W] === WATER) || (i < W * (H - 1) && mat[i + W] === WATER);
}

/** Water leaves a cord damp for a moment, all the way through its two cells. */
function soakCords(s, i, x) {
  const { mat, soak } = s;
  const till = s.tick + DAMP;
  if (x > 1 && mat[i - 1] === FUSE) soak[i - 1] = soak[i - 2] = till;
  if (x < W - 2 && mat[i + 1] === FUSE) soak[i + 1] = soak[i + 2] = till;
  if (i >= 2 * W && mat[i - W] === FUSE) soak[i - W] = soak[i - 2 * W] = till;
  if (i < W * (H - 2) && mat[i + W] === FUSE) soak[i + W] = soak[i + 2 * W] = till;
}

/** A plank lying on water, or with water on top, is wet right through. */
function soaked(s, i) {
  for (let k = 1; k <= 4 && i + k * W < W * H; k++) { const m = s.mat[i + k * W]; if (m === WATER) return true; if (m !== WOOD) break; }
  for (let k = 1; k <= 4 && i - k * W >= 0; k++) { const m = s.mat[i - k * W]; if (m === WATER) return true; if (m !== WOOD) break; }
  return false;
}

/** Set a cell burning. Returns true if it caught. */
function ignite(s, i, delay = 7) {
  const m = s.mat[i];
  if (s.aux[i] && m !== VAULT) return false;       // already burning
  switch (m) {
    case OIL: s.aux[i] = 50 + (rnd(s) & 31); break;
    case WOOD: if (soaked(s, i)) return false; s.aux[i] = 150 + (rnd(s) & 63); break;
    // A cord is two cells thick, and water on one side soaks both.
    case FUSE: if (wet(s, i) || s.soak[i] > s.tick) return false; s.aux[i] = 26; break;
    case POWDER: if (wet(s, i)) return false; s.aux[i] = delay; break;
    case GAS: s.mat[i] = FIRE; s.aux[i] = 13 + (rnd(s) & 7); break;
    case COPPER: s.aux[i] = HOT; return true;
    default: return false;
  }
  s.events.push({ t: 'catch', m, i });
  if (m === POWDER) warnVaults(s, i);
  return true;
}

/** Powder about to go off close to a closed vault: the view slows down for it. */
function warnVaults(s, i) {
  const x = i % W;
  const y = (i / W) | 0;
  for (const v of s.vaults) {
    if (v.open) continue;
    const dx = Math.max(v.x - x, 0, x - (v.x + v.w - 1));
    const dy = Math.max(v.y - y, 0, y - (v.y + v.h - 1));
    if (dx * dx + dy * dy < 14 * 14) s.events.push({ t: 'near', x: v.x + (v.w >> 1), y: v.y + (v.h >> 1) });
  }
}

/** What a hot cell does to one neighbour. */
function warm(s, j) {
  const m = s.mat[j];
  const p = CATCH[m];
  if (!p) return;
  if ((rnd(s) & 255) >= p) return;
  if (m === ICE) { s.mat[j] = WATER; s.aux[j] = 0; if ((rnd(s) & 7) === 0) s.events.push({ t: 'melt', i: j }); } else ignite(s, j);
}

function warmAround(s, i, x) {
  if (x > 0) warm(s, i - 1);
  if (x < W - 1) warm(s, i + 1);
  if (i >= W) warm(s, i - W);
  if (i < W * (H - 1)) warm(s, i + W);
}

function boil(s, j, p) {
  if ((rnd(s) & 255) < p) { s.mat[j] = STEAM; s.aux[j] = 90 + (rnd(s) & 63); }
}

/** Index of a water cell touching i, or -1. */
function waterBy(s, i, x) {
  const { mat } = s;
  if (i >= W && mat[i - W] === WATER) return i - W;
  if (x > 0 && mat[i - 1] === WATER) return i - 1;
  if (x < W - 1 && mat[i + 1] === WATER) return i + 1;
  if (i < W * (H - 1) && mat[i + W] === WATER) return i + W;
  return -1;
}

function swap(s, a, b) {
  const { mat, aux, shade, stamp } = s;
  let t = mat[a]; mat[a] = mat[b]; mat[b] = t;
  t = aux[a]; aux[a] = aux[b]; aux[b] = t;
  t = shade[a]; shade[a] = shade[b]; shade[b] = t;
  stamp[a] = stamp[b] = s.tick & 255;
}

export const gasAt = (m) => m === EMPTY || m === FIRE || m === STEAM || m === SMOKE || m === GAS;

// --- what the player does while it burns ----------------------------------------------

/** Lets a piece go into the burning world. False if it does not fit there. */
export function dropLive(s, p, id) {
  const cells = pieceCells(s.mat, s.level, p.kind, p.x, p.y, gasAt);
  if (!cells) return false;
  const loose = !!PIECES[p.kind].r;
  const { mat } = PIECES[p.kind];
  for (const i of cells) { s.mat[i] = mat; s.aux[i] = 0; s.own[i] = loose ? 0 : id; }
  if (!loose && s.bodies) s.bodies.push({ id, mat, hang: false, cells: cells.slice().sort((a, b) => b - a), v: 0, fell: 0 });
  if (p.kind === 'salt') s.slow = true;
  return true;
}

/** A tap on gadget number k. */
export function tapGadget(s, k) {
  const g = s.gads[k];
  if (!g) return false;
  if (g.type === 'valve') {
    if (!g.left) return false;
    g.on = !g.on; g.t = s.tick;
  } else if (g.type === 'bellows') {
    if (g.on || s.tick < g.t) return false;
    g.on = true; g.t = s.tick + PUFF;
  } else {
    const now = tiltCells(g, g.side);
    const next = tiltCells(g, -g.side);
    const keep = new Set(next);
    const gap = now.filter((i) => !keep.has(i));
    for (const i of gap) { s.mat[i] = EMPTY; s.aux[i] = 0; }
    for (const i of next) {
      const m = s.mat[i];
      if (m === IRON) continue;
      if (!gasAt(m) && !LOOSE[m] && m !== GOLD && m !== SCRAP) continue;      // a wall is in the way there
      if (!gasAt(m)) {                                                     // what lay there is flung to the other side
        const j = gap.find((q) => s.mat[q] === EMPTY);
        if (j !== undefined) { s.mat[j] = m; s.aux[j] = s.aux[i]; s.shade[j] = s.shade[i]; }
      }
      s.mat[i] = IRON; s.aux[i] = 0;
    }
    g.side = -g.side; g.t = s.tick;
  }
  s.events.push({ t: g.type, x: g.x, y: g.y, on: g.on, dir: g.dir || g.side, k });
  return true;
}

/** One thing the player did, as levels.js writes it: [tick, 'drop', kind, x, y], [tick, 'tap', k] or [tick, 'throw', vx, vy]. */
export function doMove(s, [, what, a, b, c], id = 99) {
  if (what === 'drop') return dropLive(s, { kind: a, x: b, y: c }, id);
  return what === 'tap' ? tapGadget(s, a) : fling(s, a, b);
}

/** Flick throws a spark. Speeds are whole 256ths of a cell a tick. */
export function fling(s, vx, vy) {
  if (s.sparks <= 0 || s.state !== 'run') return false;
  s.sparks--;
  const [x, y] = s.level.match;
  s.embers.push({ x: (x << 8) + 128, y: (y << 8) - 1500, vx: vx | 0, vy: vy | 0, bounced: 0, rest: 0 });
  s.events.push({ t: 'fling', x, y: y - 6 });
  return true;
}

function runGadgets(s) {
  for (const g of s.gads) {
    if (!g.on) continue;
    if (g.type === 'valve') {
      for (let n = 0; n < g.rate && g.left > 0; n++) {
        const i = g.y * W + g.x + (rnd(s) % 7) - 3;
        if (!gasAt(s.mat[i]) || (g.mat === GAS && s.mat[i] === GAS)) continue;
        s.mat[i] = g.mat; s.aux[i] = 0; g.left--; s.busy++;
      }
      if (!g.left) { g.on = false; s.events.push({ t: 'dry', x: g.x, y: g.y }); }
    } else if (s.tick >= g.t) { g.on = false; g.t = s.tick + REST; } else blow(s, g);
  }
}

/** Air from a bellows carries flames, gas, smoke and sparks along with it. */
function blow(s, g) {
  const { mat, aux, stamp } = s;
  const now = s.tick & 255;
  for (let y = Math.max(1, g.y - (g.tall >> 1)); y <= Math.min(H - 2, g.y + (g.tall >> 1)); y++) {
    // How far the air gets along this row before something solid stops it.
    let far = 0;
    while (far < g.reach) {
      const x = g.x + g.dir * (far + 1);
      if (x < 0 || x >= W) break;
      const m = mat[y * W + x];
      if (!gasAt(m) && m !== FUSE && m !== OIL && m !== WOOD) break;
      far++;
    }
    for (let k = far; k >= 0; k--) {
      const x = g.x + g.dir * k;
      if (x < 1 || x >= W - 1) continue;
      let i = y * W + x;
      const m = mat[i];
      const ahead = i + g.dir;
      if (aux[i] && (m === WOOD || m === FUSE || m === OIL || m === SALT || m === COPPER)) {
        // A gust tears the flame off sideways.
        if (mat[ahead] === EMPTY && (rnd(s) & 1)) { mat[ahead] = FIRE; aux[ahead] = 14 + (rnd(s) & 7); stamp[ahead] = now; }
        continue;
      }
      if (m !== FIRE && m !== GAS && m !== SMOKE && m !== STEAM) continue;
      for (let q = 0; q < 3; q++) {
        const j = i + g.dir;
        const nx = j % W;
        if (nx < 1 || nx >= W - 1 || (mat[j] !== EMPTY && !(m === FIRE && mat[j] === SMOKE))) break;
        swap(s, i, j); i = j;
      }
      if (mat[i] !== FIRE) continue;
      s.heat++;
      warmAround(s, i, i % W);
      if (mat[i] === FIRE && (rnd(s) & 1) && --aux[i] <= 1) { mat[i] = SMOKE; aux[i] = 20; }
    }
  }
  const inside = (cx, cy) => Math.abs(cy - g.y) <= g.tall >> 1 && (cx - g.x) * g.dir >= -2 && (cx - g.x) * g.dir <= g.reach;
  for (let k = 0; k < s.fly; k++) if (inside(s.fx[k] >> 8, s.fy[k] >> 8)) s.fvx[k] += g.dir * 40;
  for (const e of s.embers) if (!e.rest && inside(e.x >> 8, e.y >> 8)) { e.vx += g.dir * 80; e.vy -= 30; }
}

/** Thrown sparks: they arc, bounce off walls, and set light to what burns. */
function moveEmbers(s) {
  const { mat, aux } = s;
  s.embers = s.embers.filter((e) => {
    s.heat++;
    const touch = () => {
      const cx = e.x >> 8;
      const cy = Math.max(0, e.y >> 8);
      let hit = false;
      for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x;
        // Ice gives way a little further out, so one spark gets through a thin sheet.
        if (mat[i] !== ICE && (Math.abs(x - cx) > 1 || Math.abs(y - cy) > 1)) continue;
        if (mat[i] === WATER) { mat[i] = STEAM; aux[i] = 60; s.events.push({ t: 'hiss', i }); s.doused += 5; return 'wet'; }
        if (mat[i] === ICE) { mat[i] = WATER; aux[i] = 0; hit = true; } else if (CATCH[mat[i]] && ignite(s, i)) hit = true;
      }
      return hit;
    };
    if (e.rest) {                                   // lying there, glowing out
      if (!gasAt(mat[Math.min(H - 1, (e.y >> 8) + 1) * W + (e.x >> 8)])) { if (touch() === 'wet') return false; } else { e.rest = 0; return true; }
      s.lastHot = Math.max(0, Math.min(H - 1, e.y >> 8)) * W + (e.x >> 8);
      return --e.rest > 0;
    }
    e.vy = Math.min(900, e.vy + 14);
    const n = (Math.max(Math.abs(e.vx), Math.abs(e.vy)) >> 7) + 1;
    for (let q = 0; q < n; q++) {
      const nx = e.x + ((e.vx / n) | 0);
      const ny = e.y + ((e.vy / n) | 0);
      if (ny >= H << 8) return false;
      if (nx < 0 || nx >= W << 8) { e.vx = -(e.vx >> 1); continue; }
      const cx = nx >> 8;
      const cy = Math.max(0, ny >> 8);
      const m = mat[cy * W + cx];
      if (m === GAS) ignite(s, cy * W + cx);
      if (gasAt(mat[cy * W + cx])) { e.x = nx; e.y = ny; continue; }
      const t = touch();
      s.lastHot = cy * W + cx;
      if (t) { s.events.push({ t: 'land', x: cx, y: cy }); return false; }
      // Nothing here burns: bounce, a little lower each time.
      const side = (e.y >> 8) >= 0 && !gasAt(mat[Math.min(H - 1, e.y >> 8) * W + cx]);
      if (side) e.vx = -((e.vx * 9) >> 4); else { e.vy = -((e.vy * 9) >> 4); e.vx = (e.vx * 13) >> 4; }
      s.events.push({ t: 'bounce', x: cx, y: cy });
      if (++e.bounced > 4 || Math.abs(e.vx) + Math.abs(e.vy) < 90) { e.rest = 50; e.vx = e.vy = 0; }
      break;
    }
    return true;
  });
}

function throwCell(s, i, vx, vy) {
  if (s.fly >= MAX_FLY) return false;
  const k = s.fly++;
  s.fx[k] = ((i % W) << 8) + 128; s.fy[k] = (((i / W) | 0) << 8) + 128;
  s.fvx[k] = vx; s.fvy[k] = vy;
  s.fm[k] = s.mat[i]; s.fa[k] = s.aux[i]; s.fs[k] = s.shade[i];
  s.mat[i] = EMPTY; s.aux[i] = 0;
  return true;
}

function explode(s, i0) {
  const { mat, aux, q } = s;
  const x0 = i0 % W;
  const y0 = (i0 / W) | 0;
  // Take the connected powder within reach. What is left over is set off by
  // the blast a moment later, so a long trail goes boom-boom-boom.
  let n = 0;
  let sx = 0;
  let sy = 0;
  q[n++] = i0; mat[i0] = FIRE; aux[i0] = 12;
  for (let h = 0; h < n; h++) {
    const i = q[h];
    const x = i % W;
    const y = (i / W) | 0;
    sx += x; sy += y;
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
      const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if ((nx - x0) * (nx - x0) + (ny - y0) * (ny - y0) > 81) continue;
      const j = ny * W + nx;
      if (mat[j] !== POWDER || wet(s, j)) continue;
      mat[j] = FIRE; aux[j] = 8 + (rnd(s) & 15);
      q[n++] = j;
    }
  }
  const cx = (sx / n) | 0;
  const cy = (sy / n) | 0;
  const reach = 5 + isqrt(n);
  s.booms++;
  s.lastHot = i0;
  s.events.push({ t: 'boom', x: cx, y: cy, n, reach });

  for (let k = 0; k < RAYS; k++) {
    let e = reach;
    let last = -1;
    for (let d = 1; e > 0 && d < 40; d++) {
      const x = cx + ((RX[k] * d + 512) >> 10);
      const y = cy + ((RY[k] * d + 512) >> 10);
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      const i = y * W + x;
      if (i === last) continue;
      last = i;
      const push = 40 + e * 34;
      const vx = (RX[k] * push) >> 10;
      const vy = ((RY[k] * push) >> 10) - 120;
      switch (mat[i]) {
        case EMPTY: case SMOKE: case STEAM:
          if (d < reach >> 1 && (rnd(s) & 3) === 0) { mat[i] = FIRE; aux[i] = 5 + (rnd(s) & 7); }
          e -= 1; break;
        case FIRE: e -= 1; break;
        case OIL: ignite(s, i); if (e > 4) throwCell(s, i, vx, vy); e -= 1; break;
        case WATER: if (e > 4) throwCell(s, i, vx, vy); e -= 2; break;
        case GOLD: case SCRAP: case SALT: throwCell(s, i, vx, vy); e -= 1; break;
        case GAS: ignite(s, i); e -= 1; break;
        case COPPER: ignite(s, i); e = 0; break;
        case GLASS: smash(s, i); e -= 2; break;
        case POWDER: if (!ignite(s, i, 5) && !aux[i]) throwCell(s, i, vx, vy); e -= 1; break;
        case FUSE: ignite(s, i); e -= 1; break;
        case WOOD: if (e > 6) { mat[i] = FIRE; aux[i] = 10 + (rnd(s) & 15); e -= 4; } else { ignite(s, i); e = 0; } break;
        case ICE: if (e > 4) { mat[i] = WATER; aux[i] = 0; e -= 3; } else e = 0; break;
        case STONE: if (e > 10) { mat[i] = EMPTY; e -= 6; s.events.push({ t: 'chip', i }); } else e = 0; break;
        case VAULT: {
          const v = s.vaults[aux[i]];
          if (!v.open) { v.hp -= e; s.hurt += e; v.hit = s.tick; }
          e = 0; break;
        }
        default: e = 0;
      }
    }
  }
}

/** Glass goes all at once: every pane joined to this one. */
function smash(s, i0) {
  const { mat, q } = s;
  // A blast uses s.q only while gathering powder, so it is free here.
  let n = 0;
  q[n++] = i0; mat[i0] = EMPTY;
  let sx = 0;
  let sy = 0;
  for (let h = 0; h < n; h++) {
    const i = q[h];
    const x = i % W;
    sx += x; sy += (i / W) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j >= 0 && j < W * H && mat[j] === GLASS) { mat[j] = EMPTY; q[n++] = j; }
    }
  }
  s.events.push({ t: 'smash', x: (sx / n) | 0, y: (sy / n) | 0, n, cells: Array.from(q.subarray(0, Math.min(n, 400))) });
}

/** Gathers planks, slabs, bars and blocks, each as one thing that can fall. */
function findBodies(s) {
  const by = new Map();
  for (let i = W * H - 1; i >= 0; i--) {
    if (!s.own[i] || !RIGID[s.mat[i]]) continue;
    if (!by.has(s.own[i])) by.set(s.own[i], { id: s.own[i], mat: s.mat[i], hang: false, cells: [], v: 0, fell: 0 });
    by.get(s.own[i]).cells.push(i);
  }
  for (const b of s.blocks) if (by.has(b.id)) by.get(b.id).hang = b.hang;
  s.bodies = [...by.values()];
}

/** Lets anything rigid fall when nothing holds it any more. */
function dropBlocks(s) {
  const { mat, aux, shade, own } = s;
  for (const b of s.bodies) {
    if (!b.cells.length) continue;
    // Burnt, melted or chipped cells are no longer part of it.
    b.cells = b.cells.filter((i) => mat[i] === b.mat && own[i] === b.id);
    b.v = Math.min(3 * 8, b.v + 1);
    for (let n = 1 + (b.v >> 3); n > 0; n--) {
      let held = b.hang && b.cells.some((i) => i >= W && mat[i - W] === FUSE);
      let glass = -1;
      for (const i of b.cells) {
        const d = i + W;
        if (held || d >= W * H) { held = true; break; }
        const m = mat[d];
        if ((own[d] === b.id && m === b.mat) || gasAt(m) || (SINKER[b.mat] && (m === WATER || m === OIL))) continue;
        if (m === GLASS && b.fell > 3 && SINKER[b.mat]) { glass = d; continue; }
        held = true; break;
      }
      if (held) {
        if (b.fell > 3) s.events.push({ t: 'thud', x: b.cells[0] % W, y: (b.cells[0] / W) | 0, n: b.cells.length });
        b.v = 0; b.fell = 0;
        break;
      }
      if (glass >= 0) smash(s, glass);
      for (let k = 0; k < b.cells.length; k++) {
        const i = b.cells[k];
        const d = i + W;
        for (const g of [mat, aux, shade, own]) { const t = g[i]; g[i] = g[d]; g[d] = t; }
        b.cells[k] = d;
      }
      b.fell++; s.busy++;
    }
  }
}

/** Plates feel anything lying on them for a moment; then their gate slides away. */
function pressPlates(s) {
  const { mat, aux } = s;
  s.plates.forEach((p, id) => {
    const [gx, gy, gw, gh] = p.gate;
    if (!p.on) {
      let load = 0;
      for (let x = p.x; x < p.x + p.w; x++) { const m = mat[(p.y - 1) * W + x]; if (!gasAt(m) && m !== FUSE) load++; }
      p.t = load * 2 >= p.w ? p.t + 1 : 0;
      if (p.t > 8) { p.on = true; p.t = 0; s.events.push({ t: 'press', x: p.x + (p.w >> 1), y: p.y, id }); }
      return;
    }
    const long = Math.max(gw, gh);
    if (p.t >= long) return;
    s.busy++;
    for (let k = 0; k < Math.min(gw, gh); k++) {
      const i = gw > gh ? (gy + k) * W + gx + gw - 1 - p.t : (gy + gh - 1 - p.t) * W + gx + k;
      if (mat[i] === GATE) { mat[i] = EMPTY; aux[i] = 0; }
    }
    p.t++;
  });
}

function burst(s, v, id) {
  v.open = true;
  s.events.push({ t: 'open', x: v.x + (v.w >> 1), y: v.y + (v.h >> 1), id });
  for (let y = v.y; y < v.y + v.h; y++) {
    for (let x = v.x; x < v.x + v.w; x++) {
      const i = y * W + x;
      const side = x - (v.x + (v.w >> 1));
      if (s.mat[i] === VAULT && s.aux[i] === id) {
        s.aux[i] = 0;
        s.mat[i] = (rnd(s) & 3) === 0 ? SCRAP : EMPTY;
        if (s.mat[i] === SCRAP) throwCell(s, i, side * 30 + (rnd(s) & 255) - 128, -200 - (rnd(s) & 511));
      } else if (s.mat[i] === GOLD) {
        // Two coins for every cell: a vault should pour.
        throwCell(s, i, side * 26 + (rnd(s) & 511) - 256, -260 - (rnd(s) & 767));
        s.mat[i] = GOLD;
        throwCell(s, i, side * 14 + (rnd(s) & 511) - 256, -120 - (rnd(s) & 511));
      }
    }
  }
}

function moveFlying(s) {
  const { mat, aux, shade, fx, fy, fvx, fvy, fm, fa, fs } = s;
  for (let k = 0; k < s.fly; k++) {
    fvy[k] += 22;
    if (fvy[k] > 1024) fvy[k] = 1024;
    const n = (Math.max(Math.abs(fvx[k]), Math.abs(fvy[k])) >> 8) + 1;
    let landed = false;
    for (let q = 0; q < n && !landed; q++) {
      const ox = fx[k];
      const oy = fy[k];
      let nx = ox + ((fvx[k] / n) | 0);
      const ny = oy + ((fvy[k] / n) | 0);
      if (nx < 0 || nx >= W << 8) { fvx[k] = -(fvx[k] >> 1); nx = ox; }
      const cx = nx >> 8;
      const cy = ny >> 8;
      if (cy >= 0 && (cy >= H || !gasAt(mat[cy * W + cx]))) {
        landed = true;
        // Settle in the nearest free cell at or above where it was.
        let y = Math.min(oy >> 8, H - 1);
        const x = ox >> 8;
        while (y >= 0 && !gasAt(mat[y * W + x])) y--;
        if (y >= 0) {
          const i = y * W + x;
          mat[i] = fm[k]; aux[i] = fa[k]; shade[i] = fs[k];
        }
      } else { fx[k] = nx; fy[k] = ny; }
    }
    if (landed) {
      const e = --s.fly;
      fx[k] = fx[e]; fy[k] = fy[e]; fvx[k] = fvx[e]; fvy[k] = fvy[e];
      fm[k] = fm[e]; fa[k] = fa[e]; fs[k] = fs[e];
      k--;
    } else if (fm[k] === FIRE) {
      s.heat++;
    } else if (fm[k] === OIL && fa[k] > 1) {
      s.heat++;
      if (fa[k] > 4) fa[k]--;
    }
  }
}

/** Grain: straight down, else down a side. Sinks through liquids. */
function fall(s, i, x, y) {
  if (y === H - 1) return;
  const { mat } = s;
  const d = i + W;
  const below = mat[d];
  if (gasAt(below)) { swap(s, i, d); s.busy++; return; }
  if ((below === WATER || below === OIL) && (rnd(s) & 1)) { swap(s, i, d); return; }
  const o = rnd(s) & 1 ? 1 : -1;
  for (let q = 0; q < 2; q++) {
    const nx = x + (q ? -o : o);
    if (nx < 0 || nx >= W) continue;
    const j = d + (nx - x);
    if (gasAt(mat[j]) && gasAt(mat[i + (nx - x)])) { swap(s, i, j); return; }
  }
}

function flow(s, i, x, y, m) {
  const { mat } = s;
  if (y < H - 1) {
    const d = i + W;
    const below = mat[d];
    if (gasAt(below) || (m === WATER && below === OIL)) { swap(s, i, d); s.busy++; return; }
    const o = rnd(s) & 1 ? 1 : -1;
    for (let q = 0; q < 2; q++) {
      const nx = x + (q ? -o : o);
      if (nx < 0 || nx >= W) continue;
      if (gasAt(mat[d + nx - x]) && gasAt(mat[i + nx - x])) { swap(s, i, d + nx - x); return; }
    }
  }
  // Level out: slide sideways until something is in the way or there is a drop.
  const dir = rnd(s) & 1 ? 1 : -1;
  let to = i;
  for (let k = 1; k <= 5; k++) {
    const nx = x + dir * k;
    if (nx < 0 || nx >= W) break;
    const j = i + dir * k;
    if (!gasAt(mat[j]) && !(m === WATER && mat[j] === OIL)) break;
    to = j;
    if (y < H - 1 && gasAt(mat[j + W])) break;
  }
  if (to !== i) swap(s, i, to);
}

/** Gas: water upside down. It bubbles up through liquid and spreads under a ceiling. */
function drift(s, i, x, y) {
  if (y === 0) { s.mat[i] = EMPTY; return; }
  const { mat } = s;
  const free = (m) => m === EMPTY || m === SMOKE || m === STEAM;
  const u = i - W;
  if (free(mat[u]) || mat[u] === WATER || mat[u] === OIL) { swap(s, i, u); return; }
  const o = rnd(s) & 1 ? 1 : -1;
  for (let q = 0; q < 2; q++) {
    const d = q ? -o : o;
    if (x + d >= 0 && x + d < W && free(mat[u + d]) && free(mat[i + d])) { swap(s, i, u + d); return; }
  }
  let to = i;
  for (let k = 1; k <= 5; k++) {
    if (x + o * k < 0 || x + o * k >= W || !free(mat[i + o * k])) break;
    to = i + o * k;
    if (free(mat[to - W])) break;
  }
  if (to !== i) swap(s, i, to);
}

/** Firesalt next to water or steam. */
function damp(s, i, x) {
  const { mat } = s;
  const w = (m) => m === WATER || m === STEAM;
  return (x > 0 && w(mat[i - 1])) || (x < W - 1 && w(mat[i + 1])) || (i >= W && w(mat[i - W])) || (i < W * (H - 1) && w(mat[i + W]));
}

function rise(s, i, x, y) {
  if (y === 0) { s.mat[i] = EMPTY; s.aux[i] = 0; return; }
  const { mat } = s;
  const o = (rnd(s) % 3) - 1;
  const nx = x + o;
  const free = (m) => m === EMPTY || m === SMOKE;
  if (mat[i] === STEAM && mat[i - W] === WATER) { swap(s, i, i - W); return; }      // a bubble
  if (nx >= 0 && nx < W && free(mat[i - W + o])) { swap(s, i, i - W + o); return; }
  if (free(mat[i - W])) { swap(s, i, i - W); return; }
  if (nx >= 0 && nx < W && o && free(mat[i + o])) swap(s, i, i + o);
}

export function step(s) {
  if (!s.still) settle(s);
  const { mat, aux, stamp } = s;
  s.tick++;
  const now = s.tick & 255;
  s.heat = 0;
  s.busy = 0;
  if (!s.bodies) { findBodies(s); s.soak = new Int32Array(W * H); }

  // The match: a steady little flame for a second and a half.
  const mt = s.level.match;
  if (s.tick === MATCH_AT) s.events.push({ t: 'match' });
  if (s.tick >= MATCH_AT && s.tick < MATCH_UNTIL && !s.level.sparks) {
    s.heat++;
    for (let y = mt[1] - 1; y <= mt[1] + 1; y++) {
      for (let x = mt[0] - 1; x <= mt[0] + 1; x++) {
        const i = y * W + x;
        if (mat[i] === EMPTY || mat[i] === SMOKE) { mat[i] = FIRE; aux[i] = 4 + (rnd(s) & 3); } else warm(s, i);
      }
    }
  }
  for (const e of s.level.drips || []) {
    if (s.tick % e.every === 0 && gasAt(mat[e.y * W + e.x])) { mat[e.y * W + e.x] = e.mat; aux[e.y * W + e.x] = 0; }
  }

  if (s.gads.length) runGadgets(s);
  if (s.embers.length) moveEmbers(s);

  const ltr = s.tick & 1;
  for (let y = H - 1; y >= 0; y--) {
    for (let c = 0; c < W; c++) {
      const x = ltr ? c : W - 1 - c;
      const i = y * W + x;
      const m = mat[i];
      if (STILL[m]) continue;
      if (stamp[i] === now) continue;

      if (m === FIRE) {
        s.heat++; if (s.lastHot < 0) s.lastHot = i;
        const w = waterBy(s, i, x);
        if (w >= 0) { mat[i] = EMPTY; aux[i] = 0; boil(s, w, 40); s.doused++; continue; }
        warmAround(s, i, x);
        if (mat[i] !== FIRE) continue;
        if (aux[i] <= 1) {
          if ((rnd(s) & 3) === 0) { mat[i] = SMOKE; aux[i] = 30 + (rnd(s) & 31); } else { mat[i] = EMPTY; aux[i] = 0; }
          continue;
        }
        aux[i]--;
        rise(s, i, x, y);
        continue;
      }
      if (m === STEAM || m === SMOKE) {
        if (aux[i] <= 1) { mat[i] = EMPTY; aux[i] = 0; continue; }
        aux[i]--;
        if (m === STEAM || (rnd(s) & 1)) rise(s, i, x, y);
        continue;
      }

      if (m === GAS) { drift(s, i, x, y); continue; }
      if (m === COPPER) {
        if (!aux[i]) continue;
        s.heat++; s.lastHot = i;
        // Heat runs on only from the newly hot end, or a bar would never cool.
        const fresh = aux[i]-- > HOT / 2;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j < 0 || j >= W * H) continue;
          if (mat[j] === WATER) boil(s, j, 14); else if (mat[j] !== COPPER || fresh) warm(s, j);
        }
        continue;
      }
      if (m === SALT) {
        if (!aux[i]) {
          if (damp(s, i, x)) { aux[i] = 60 + (rnd(s) & 31); if ((rnd(s) & 3) === 0) s.events.push({ t: 'fizz', i }); }
        } else {
          s.heat++; s.lastHot = i;
          for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
            if (j < 0 || j >= W * H) continue;
            if (mat[j] === WATER) boil(s, j, 10); else if (mat[j] === SALT) { if (!aux[j] && (rnd(s) & 255) < 40) aux[j] = 60 + (rnd(s) & 31); } else warm(s, j);
          }
          if (y > 0 && mat[i - W] === EMPTY && (rnd(s) & 255) < 110) { mat[i - W] = FIRE; aux[i - W] = 6 + (rnd(s) & 7); stamp[i - W] = now; }
          if (--aux[i] === 0) { mat[i] = (rnd(s) & 1) ? SMOKE : EMPTY; aux[i] = mat[i] === SMOKE ? 40 : 0; continue; }
        }
        fall(s, i, x, y);
        continue;
      }

      if (aux[i]) {                                  // burning
        s.heat++; s.lastHot = i;
        if (m === POWDER) {
          if (wet(s, i)) { aux[i] = 0; s.doused++; } else if (--aux[i] === 0) { explode(s, i); continue; }
        } else {
          const w = waterBy(s, i, x);
          if (w >= 0) {
            if (m === OIL) boil(s, w, 2);
            else if ((rnd(s) & 255) < 60) { aux[i] = 0; boil(s, w, 60); s.doused++; s.events.push({ t: 'hiss', i }); continue; }
          }
          warmAround(s, i, x);
          if (m === FUSE) {                          // cords may run diagonally
            for (const j of [i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (mat[j] === FUSE) warm(s, j);
          }
          if (y > 0 && mat[i - W] === EMPTY && (rnd(s) & 255) < (m === FUSE ? 90 : m === OIL ? 60 : 40)) {
            mat[i - W] = FIRE; aux[i - W] = 5 + (rnd(s) & 7); stamp[i - W] = now;
          }
          // Burnt-out wood drops embers, so fire can also find its way down.
          if (m === WOOD && aux[i] === 1 && (rnd(s) & 3) === 0) {
            mat[i] = FIRE; aux[i] = 14;
            if (throwCell(s, i, (rnd(s) & 127) - 64, 0)) continue;
          }
          if (--aux[i] === 0) { mat[i] = (rnd(s) & 3) === 0 ? SMOKE : EMPTY; aux[i] = mat[i] === SMOKE ? 40 : 0; continue; }
        }
      }
      if (m === POWDER || m === GOLD || m === SCRAP) fall(s, i, x, y);
      else if (m === OIL) flow(s, i, x, y, m);
      else if (m === WATER) { soakCords(s, i, x); flow(s, i, x, y, m); }
    }
  }

  moveFlying(s);
  if (s.bodies.length) dropBlocks(s);
  if (s.plates.length) pressPlates(s);

  let shut = 0;
  s.vaults.forEach((v, id) => {
    if (!v.open && v.hp <= 0) burst(s, v, id);
    if (!v.open) shut++;
  });

  if (s.state === 'run') {
    if (!shut) {
      s.state = 'won'; s.wonAt = s.tick;
      s.events.push({ t: 'won' });
    } else {
      // Water still on its way to firesalt or a plate is not the end yet.
      s.quiet = s.heat || s.sparks > 0 || s.tick < MATCH_UNTIL || (s.slow && s.busy > 1) ? 0 : s.quiet + 1;
      if (s.quiet > (s.slow ? 50 : 20) || s.tick > s.limit) {
        s.state = 'lost';
        s.events.push({ t: 'lost' });
      }
    }
  } else if (s.state === 'won' && s.tick === s.wonAt + 45) {
    // The finale: whatever is left goes up as well.
    for (let i = 0; i < mat.length; i++) {
      if ((mat[i] === POWDER || mat[i] === OIL) && (rnd(s) & 63) === 0) ignite(s, i, 4 + (rnd(s) & 31));
    }
  }
}

/** Why it fizzled, in words a player can use. */
export function failReason(s) {
  if (s.level.sparks && s.hurt === 0) return 'Out of sparks. Aim, breathe, throw.';
  if (s.hurt > 0) return 'The vault held. It needs a bigger blast.';
  if (s.doused > 12) return 'Water put the fire out.';
  return 'The fire died here.';
}

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.mat.length; i++) { h ^= s.mat[i]; h = Math.imul(h, 16777619); }
  h ^= s.tick;
  return h >>> 0;
}
