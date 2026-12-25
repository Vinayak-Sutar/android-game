// Every sound is made here, at the moment it is needed. No sound files.
//
// The chain climbs a scale: each explosion plays the next note up, so a long
// chain sounds like it is going somewhere.

let ctx = null;
let out = null;
let noise = null;
let muted = false;
let step = 0;
let lastCatch = 0;
let lastHiss = 0;

const SCALE = [0, 2, 4, 7, 9];
const note = (n) => 196 * 2 ** ((SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);

const LOUD = 2.1;
let asked = 0;                                 // when we last asked a silent phone to go on, 0 = never
let heard = -1;                                // the sound clock at the last tap, and when that was
let heardAt = 0;

/** Rounds off what is too loud. Deep notes gain overtones by it, and those a phone can play. */
function warmth() {
  const w = ctx.createWaveShaper();
  const c = new Float32Array(1025);
  for (let i = 0; i < c.length; i++) c[i] = Math.tanh(((i / 512) - 1) * 1.7) / Math.tanh(1.7);
  w.curve = c;
  return w;
}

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
  asked = 0; heard = -1; fire = null;
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -20; limit.ratio.value = 6; limit.attack.value = 0.003; limit.release.value = 0.14;
  const last = ctx.createGain();
  last.gain.value = 0.92;
  out = ctx.createGain();
  out.gain.value = muted ? 0 : LOUD;
  out.connect(limit).connect(warmth()).connect(last).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/**
 * Called on every tap: a browser starts sound only then. Calls, a locked screen
 * or another app can stop it at any time, so each tap also checks that it still
 * runs, and starts afresh when asking nicely did not help.
 */
export function wake() {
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
    if (hidden) { ctx.close().catch(() => {}); ctx = null; fire = null; still?.pause(); }
    return;
  }
  if (hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
}

export function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : LOUD; if (ctx) claim(); }

/** What the phone says about the sound, for a screenshot when it is silent. */
export const soundState = () => [ctx ? ctx.state : 'not started', ctx ? `${ctx.currentTime.toFixed(1)}s` : '',
  navigator.audioSession ? navigator.audioSession.type : still ? 'silent track' : 'no session',
  navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'home screen' : 'browser'].filter(Boolean).join(', ');

let fire = null;                               // the roar under everything that burns
let nextCrack = 0;
/** n: how many cells burn. rate: the speed of time, so slow motion growls. */
export function burn(n, rate = 1) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  if (!fire) {
    if (!n) return;
    const src = ctx.createBufferSource();
    src.buffer = noise; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(out);
    src.start();
    fire = { src, f, g };
  }
  const size = Math.min(1, Math.sqrt(n / 260));
  fire.g.gain.setTargetAtTime(n ? 0.035 + 0.15 * size : 0, t, n ? 0.12 : 0.2);
  fire.f.frequency.setTargetAtTime((760 - 260 * size) * (0.55 + 0.45 * rate), t, 0.1);
  fire.src.playbackRate.setTargetAtTime(0.45 + 0.55 * rate, t, 0.1);
  if (!n || muted || t < nextCrack) return;
  nextCrack = t + (0.03 + Math.random() * 0.2) / (0.35 + size) / Math.max(0.25, rate);
  hush(0.02 + Math.random() * 0.03, { vol: 0.1 + Math.random() * 0.22, from: 1400 + Math.random() * 2600, type: 'bandpass', q: 1.6 });
}

function tone(freq, dur, { type = 'sine', vol = 0.2, to = freq, at = 0, attack = 0.004 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}

function hush(dur, { vol = 0.2, from = 1000, to = from, type = 'lowpass', at = 0, q = 0.7 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const n = ctx.createBufferSource();
  n.buffer = noise; n.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(out);
  n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.02);
}

const tapped = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
const buzz = (p) => { if (!muted && navigator.vibrate && tapped()) { try { navigator.vibrate(p); } catch { /* not allowed yet */ } } };

export const sfx = {
  start() { step = 0; },
  tap() { tone(620, 0.07, { type: 'triangle', vol: 0.1, to: 900 }); },
  pick() { tone(480, 0.09, { type: 'triangle', vol: 0.13, to: 760 }); buzz(6); },
  place() { tone(300, 0.1, { type: 'triangle', vol: 0.3, to: 170 }); hush(0.06, { vol: 0.3, from: 2600, type: 'bandpass' }); buzz(12); },
  /** Letting go: powder rustles, liquid glugs, solid things knock. */
  drop(kind) {
    if (kind === 'gas') { hush(0.5, { vol: 0.12, from: 700, to: 3000, type: 'bandpass', q: 1.5 }); buzz(8); return; }
    if (kind === 'powder' || kind === 'salt') hush(0.34, { vol: 0.2, from: 3400, to: 1500, type: 'bandpass', q: 0.8 });
    else if (kind === 'oil' || kind === 'water') for (let k = 0; k < 4; k++) tone(330 - k * 24 + (kind === 'water' ? 130 : 0), 0.1, { vol: 0.13, to: 520 - k * 30, at: k * 0.075 });
    else { sfx.place(); return; }
    buzz([8, 30, 8]);
  },
  smash() { hush(0.35, { vol: 0.3, from: 6500, to: 2600, type: 'highpass' }); for (let k = 0; k < 9; k++) tone(1900 + Math.random() * 2600, 0.14, { vol: 0.06, at: Math.random() * 0.22 }); buzz([20, 20, 40]); },
  thud() { tone(120, 0.28, { vol: 0.5, to: 38 }); hush(0.12, { vol: 0.4, from: 1100, to: 300, type: 'bandpass' }); buzz(45); },
  press() { tone(420, 0.1, { type: 'square', vol: 0.06, to: 400 }); tone(630, 0.2, { type: 'triangle', vol: 0.16, at: 0.09 }); hush(0.7, { vol: 0.08, from: 300, to: 900, type: 'bandpass', q: 4 }); buzz(20); },
  fizz() {
    if (!ctx || ctx.currentTime - lastHiss < 0.07) return;
    lastHiss = ctx.currentTime;
    hush(0.16, { vol: 0.1, from: 4200 + Math.random() * 3000, to: 8000, type: 'highpass' });
  },
  valve(on) { for (let k = 0; k < 3; k++) tone(300 + k * 60, 0.06, { type: 'square', vol: 0.045, to: 260 + k * 60, at: k * 0.05 }); hush(on ? 0.9 : 0.2, { vol: 0.14, from: 500, to: on ? 1600 : 200, type: 'bandpass', q: 1.2, at: 0.1 }); buzz([10, 20, 10]); },
  dry() { for (let k = 0; k < 3; k++) tone(620 - k * 90, 0.08, { vol: 0.09, to: 900 - k * 90, at: k * 0.14 }); },
  puff() { hush(0.42, { vol: 0.36, from: 380, to: 1500, type: 'bandpass', q: 0.9 }); tone(150, 0.2, { vol: 0.16, to: 80 }); buzz(24); },
  clack() { tone(240, 0.09, { type: 'square', vol: 0.09, to: 130 }); hush(0.06, { vol: 0.24, from: 2600 }); tone(160, 0.12, { type: 'triangle', vol: 0.2, to: 90, at: 0.06 }); buzz(18); },
  fling() { hush(0.24, { vol: 0.22, from: 700, to: 3800, type: 'bandpass', q: 1.4 }); tone(260, 0.16, { type: 'triangle', vol: 0.14, to: 760 }); buzz(16); },
  bounce() { tone(760 + Math.random() * 200, 0.07, { type: 'triangle', vol: 0.12, to: 420 }); buzz(5); },
  land() { hush(0.28, { vol: 0.2, from: 3000, to: 900, type: 'bandpass' }); },
  no() { tone(230, 0.15, { type: 'square', vol: 0.13, to: 150 }); },
  match() { hush(0.35, { vol: 0.22, from: 3200, to: 900, type: 'bandpass' }); buzz(10); },
  catches() {
    if (!ctx || ctx.currentTime - lastCatch < 0.085) return;
    lastCatch = ctx.currentTime;
    hush(0.09, { vol: 0.2, from: 1500 + Math.random() * 1500, type: 'bandpass', q: 2 });
  },
  hiss() {
    if (!ctx || ctx.currentTime - lastHiss < 0.12) return;
    lastHiss = ctx.currentTime;
    hush(0.34, { vol: 0.13, from: 4200, to: 6800, type: 'highpass' });
  },
  boom(n, slow) {
    const size = Math.min(1, n / 190);
    const f = note(Math.min(step++, 19));
    tone(f, 0.24, { type: 'triangle', vol: 0.2, to: f * 1.01 });
    tone(f * 2, 0.16, { vol: 0.07 });
    tone(150 - 50 * size, 0.22 + 0.4 * size, { vol: 0.3 + 0.35 * size, to: 34 });
    hush(0.18 + 0.5 * size, { vol: 0.16 + 0.3 * size, from: slow ? 900 : 1900, to: 90 });
    hush(0.1 + 0.16 * size, { vol: 0.4 + 0.35 * size, from: slow ? 700 : 1500, to: 420, type: 'bandpass', q: 0.8 });   // the crack of it
    buzz(14 + Math.round(40 * size));
  },
  hold() { hush(1.1, { vol: 0.05, from: 120, to: 700, type: 'bandpass', q: 5 }); },   // slow motion begins
  clank() { tone(210, 0.7, { type: 'square', vol: 0.07, to: 196 }); tone(317, 0.6, { type: 'triangle', vol: 0.12, to: 300 }); tone(533, 0.35, { vol: 0.08 }); },
  open() {
    tone(95, 1.0, { vol: 0.7, to: 26 });
    hush(1.2, { vol: 0.5, from: 2600, to: 70 });
    hush(0.35, { vol: 0.8, from: 1700, to: 500, type: 'bandpass', q: 0.7 });
    for (let k = 0; k < 16; k++) tone(1200 + Math.random() * 1800, 0.12, { vol: 0.045, at: 0.25 + k * 0.07 + Math.random() * 0.04 });
    buzz([70, 40, 130]);
  },
  won() { [0, 2, 3, 5].forEach((n, k) => { tone(note(n + 3), 0.4, { type: 'triangle', vol: 0.16, at: k * 0.09 }); tone(note(n + 3) / 2, 0.4, { vol: 0.09, at: k * 0.09 }); }); },
  star(k) { tone(note(6 + k * 2), 0.3, { type: 'triangle', vol: 0.12 }); tone(note(6 + k * 2) * 2, 0.2, { vol: 0.06 }); buzz(14); },
  lost() { tone(440, 0.22, { type: 'triangle', vol: 0.17, to: 392 }); tone(330, 0.45, { type: 'triangle', vol: 0.17, to: 247, at: 0.17 }); },
};
