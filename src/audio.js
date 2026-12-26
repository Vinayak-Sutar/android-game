// The game's sounds: real recordings, layered and levelled by tools/make-sfx.py
// into one file, assets/sfx.mp3. Most have a few takes, and each plays at a
// slightly different pitch, so nothing repeats itself. In a chain every bang
// is a touch higher than the last. Kept round and soft on purpose: treble that
// goes on and on, like a hissing fire, is what makes a game tiring to hear.

import { FIRE, MARK, TAKES } from './sfx-map.js';
import { SOUNDS } from './assets.js';

let ctx = null;
let out = null;
let muted = false;
let asked = 0;                                 // when we last asked a silent phone to go on, 0 = never
let heard = -1;                                // the sound clock at the last tap, and when that was
let heardAt = 0;

let tape = null;                               // every sound, one after the other
let lead = 0;                                  // how much later than written they are on it
let fetching = false;
async function fetchTape() {
  if (tape || fetching) return;
  fetching = true;
  try {
    const bytes = await (await fetch(SOUNDS)).arrayBuffer();
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const got = await new Promise((ok, no) => { new Off(1, 1, 44100).decodeAudioData(bytes, ok, no)?.catch?.(no); });
    // Decoders add a little silence in front, each its own amount. The tick at MARK shows how much.
    const d = got.getChannelData(0);
    let i = 0;
    while (i < got.sampleRate * 0.25 && Math.abs(d[i]) < 0.3) i++;
    lead = i < got.sampleRate * 0.25 ? i / got.sampleRate - MARK : 0;
    tape = got;
  } catch { /* offline: the next tap tries again */ }
  fetching = false;
}
fetchTape();

const LAST = 0.88;                             // after the squeeze, which also lifts everything
const apple = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let still = null;                              // older iPhones: a silent track that keeps the sound on
/** Half a second of nothing, as a sound file. */
function silence() {
  const b = new Uint8Array(44 + 4000).fill(128);
  const v = new DataView(b.buffer);
  const text = (at, t) => { for (let i = 0; i < t.length; i++) b[at + i] = t.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, 4036, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  text(36, 'data'); v.setUint32(40, 4000, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}

/**
 * An iPhone counts sound made in code as ringer sound, so silent mode mutes it.
 * Calling the game a player puts it on the media volume, like a video. It is set
 * back first, because the phone can forget it and skips a value it thinks it has.
 */
function claim() {
  const s = navigator.audioSession;
  if (s) { try { s.type = 'auto'; if (!muted) s.type = 'playback'; } catch { /* stays as it was */ } return; }
  if (!apple()) return;
  if (muted) { still?.pause(); return; }
  if (!still) { still = new Audio(silence()); still.loop = true; }
  still.play().catch(() => {});
}

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  claim();
  ctx = new AC();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  asked = 0; heard = -1; fire = null; under = 0; nextCrack = 0; lastBoom = -9; live.clear();
  for (const k in lastAt) delete lastAt[k];             // a new clock starts at zero
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -16; limit.knee.value = 14; limit.ratio.value = 3; limit.attack.value = 0.006; limit.release.value = 0.24;
  const last = ctx.createGain();
  last.gain.value = LAST;
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 1;
  out.connect(limit).connect(last).connect(ctx.destination);
}

/**
 * Called on every tap: a browser starts sound only then. Calls, a locked screen
 * or another app can stop it at any time, so each tap also checks that it still
 * runs, and starts afresh when asking nicely did not help.
 */
export function wake() {
  fetchTape();
  if (!ctx || ctx.state === 'closed') { build(); return; }
  const now = performance.now();
  if (ctx.state !== 'running') {
    if (asked && now - asked > 1200) { ctx.close().catch(() => {}); build(); return; }
    if (!asked) asked = now;
    ctx.resume().catch(() => {});
    return;
  }
  asked = 0;
  // Says it runs, but its clock stands still: a dead one.
  if (heard >= 0 && now - heardAt > 700 && ctx.currentTime === heard) { ctx.close().catch(() => {}); build(); return; }
  if (now - heardAt > 700) { heard = ctx.currentTime; heardAt = now; }
}

/**
 * Quiet while the game is out of sight. An iPhone may bring the sound back
 * saying it runs while nothing is heard, so there the next tap starts a new one.
 */
export function rest(hidden) {
  if (!ctx || ctx.state === 'closed') return;
  heard = -1;
  if (apple()) {
    if (hidden) { ctx.close().catch(() => {}); ctx = null; fire = null; live.clear(); still?.pause(); }
    return;
  }
  if (hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
}

export function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 1; if (ctx) claim(); }

/** What the phone says about the sound, for a screenshot when it is silent. */
export const soundState = () => [tape ? 'loaded' : 'not loaded', ctx ? ctx.state : 'not started', ctx ? `${ctx.currentTime.toFixed(1)}s` : '',
  navigator.audioSession ? navigator.audioSession.type : still ? 'silent track' : 'no session',
  navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'home screen' : 'browser'].filter(Boolean).join(', ');

let pace = 1;                                  // the speed of time. Sounds of the world slow down with it
const bend = () => 0.55 + 0.45 * pace;
const live = new Set();
const lastAt = {};
const lastTake = {};

/**
 * Plays a take of a sound. gap: seconds before the same one may start again.
 * most: how many of it at once; the oldest makes room. world: it slows with time.
 */
function play(name, { vol = 1, rate = 1, vary = 0.05, at = 0, gap = 0.03, most = 3, take = -1, world = false } = {}) {
  if (!ctx || !tape || muted || (ctx.state !== 'running' && ctx.currentTime > 0)) return false;
  const t = ctx.currentTime;
  if (t - (lastAt[name] ?? -9) < gap) return false;
  lastAt[name] = t;
  const takes = TAKES[name];
  let k = take;
  if (k < 0) { k = Math.floor(Math.random() * takes.length); if (k === lastTake[name]) k = (k + 1) % takes.length; }
  lastTake[name] = k;
  const same = [...live].filter((v) => v.name === name);
  if (same.length >= most) hush(same[0], t);
  else if (live.size > 26) hush([...live][0], t);

  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = tape;
  const v = { name, src, g, world, rate: rate * (1 + (Math.random() * 2 - 1) * vary) };
  src.playbackRate.value = v.rate * (world ? bend() : 1);
  g.gain.value = vol * (0.88 + Math.random() * 0.12);
  src.connect(g).connect(out);
  src.onended = () => { live.delete(v); g.disconnect(); };
  src.start(t + at, takes[k][0] + lead, takes[k][1]);
  live.add(v);
  return true;
}
function hush(v, t) {
  live.delete(v);
  v.g.gain.setTargetAtTime(0, t, 0.02);
  v.src.stop(t + 0.12);
}

let fire = null;                               // the roar under everything that burns
let nextCrack = 0;
let under = 0;                                 // until when the fire gives way to a bang
/** n: how many cells burn. rate: the speed of time. */
export function burn(n, rate = 1) {
  if (!ctx || !tape || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  if (Math.abs(rate - pace) > 0.01) {
    pace = rate;
    for (const v of live) if (v.world) v.src.playbackRate.setTargetAtTime(v.rate * bend(), t, 0.05);
  }
  if (!fire) {
    if (!n) return;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = tape; src.loop = true;
    src.loopStart = FIRE[0] + lead; src.loopEnd = FIRE[0] + lead + FIRE[1];
    g.gain.value = 0;
    src.connect(g).connect(out);
    src.start(t, FIRE[0] + lead + Math.random() * FIRE[1]);
    fire = { src, g };
  }
  const size = Math.min(1, Math.sqrt(n / 260));
  fire.g.gain.setTargetAtTime(n ? (0.12 + 0.3 * size) * (t < under ? 0.4 : 1) : 0, t, n ? 0.12 : 0.25);
  fire.src.playbackRate.setTargetAtTime(bend() * (1.12 - 0.17 * size), t, 0.1);
  if (!n || t < nextCrack) return;
  nextCrack = t + (0.12 + Math.random() * 0.6) / (0.5 + size) / Math.max(0.25, rate);
  play('crack', { vol: 0.25 + Math.random() ** 2 * 0.65, vary: 0.15, most: 3, world: true });
}

const world = (name, o) => play(name, { world: true, ...o });
const tapped = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
const buzz = (p) => { if (!muted && navigator.vibrate && tapped()) { try { navigator.vibrate(p); } catch { /* not allowed yet */ } } };
const DROPS = { powder: 'powder', salt: 'powder', oil: 'oil', water: 'water', gas: 'gas', ice: 'ice', stone: 'stone', wood: 'place', copper: 'metal', weight: 'metal' };

let step = 0;                                  // which bang of the chain this is
let catchGap = 0;
let lastBoom = -9;
export const sfx = {
  start() { step = 0; },
  tap() { play('tap', { vary: 0.03 }); },
  pick() { play('pick'); buzz(6); },
  drop(kind) { play(DROPS[kind] || 'place'); buzz(PLOP.has(kind) ? [8, 30, 8] : 12); },
  no() { play('no', { vary: 0 }); },
  match() { world('match'); buzz(10); },
  /** Hundreds a second in a big fire: a few are enough, the roar does the rest. */
  catches() { if (world('catch', { gap: catchGap, vary: 0.12, vol: 0.9 })) catchGap = 0.5 + Math.random() * 0.8; },
  hiss() { world('hiss', { gap: 0.35, vary: 0.1 }); },
  drip() { world('drip', { gap: 0.28, vary: 0.15 }); },
  fizz() { world('fizz', { gap: 0.08, vary: 0.15 }); },
  fling() { world('fling'); buzz(16); },
  bounce() { world('bounce', { gap: 0.06, vary: 0.1 }); buzz(5); },
  land() { world('land'); },
  chip() { world('chip', { gap: 0.25, vary: 0.1 }); },
  smash() { world('smash'); buzz([20, 20, 40]); },
  thud() { world('thud', { gap: 0.1 }); buzz(45); },
  press() { world('press'); buzz(20); },
  valve(on) { world('valve', { take: on ? 0 : 1 }); buzz([10, 20, 10]); },
  dry() { world('dry'); },
  puff() { world('puff'); buzz(24); },
  clack() { world('clack'); buzz(18); },
  /** n: how much went off. */
  boom(n) {
    const size = Math.min(1, n / 130);
    const kind = n < 22 ? 'boom1' : n < 85 ? 'boom2' : 'boom3';
    // One right after another: the later ones step back, so a chain rolls and does not hammer.
    const near = ctx ? Math.max(0, 1 - (ctx.currentTime - lastBoom) / 0.5) : 0;
    if (world(kind, { gap: 0.09, most: 2, vol: (0.8 + 0.2 * size) * (1 - 0.35 * near), rate: 0.94 + Math.min(step++, 12) * 0.01 })) lastBoom = ctx.currentTime;
    if (ctx) under = ctx.currentTime + 0.2 + 0.4 * size;
    buzz(14 + Math.round(40 * size));
  },
  hold() { play('hold', { vary: 0 }); },       // slow motion begins
  clank() { play('clank', { vary: 0.02 }); },
  open() {
    play('open', { vary: 0.02 });
    play('coins', { at: 0.4, vary: 0.02 });
    if (ctx) under = ctx.currentTime + 1.2;
    buzz([70, 40, 130]);
  },
  won() { play('won', { vary: 0 }); },
  star(k) { play('star', { take: Math.min(k, 2), vary: 0 }); buzz(14); },
  lost() { play('lost', { vary: 0 }); },
};
const PLOP = new Set(['powder', 'salt', 'oil', 'water', 'gas']);
