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

/** Must be called from a tap, or the browser keeps sound off. */
export function wake() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -14; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.15;
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 0.8;
  out.connect(limit).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 0.8; }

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
  tap() { tone(520, 0.06, { type: 'triangle', vol: 0.12, to: 700 }); },
  pick() { tone(330, 0.08, { type: 'triangle', vol: 0.16, to: 520 }); buzz(6); },
  place() { tone(260, 0.09, { type: 'triangle', vol: 0.26, to: 150 }); hush(0.05, { vol: 0.12, from: 2400 }); buzz(12); },
  /** Letting go: powder rustles, liquid glugs, solid things knock. */
  drop(kind) {
    if (kind === 'gas') { hush(0.5, { vol: 0.12, from: 700, to: 3000, type: 'bandpass', q: 1.5 }); buzz(8); return; }
    if (kind === 'powder' || kind === 'salt') hush(0.34, { vol: 0.2, from: 3400, to: 1500, type: 'bandpass', q: 0.8 });
    else if (kind === 'oil' || kind === 'water') for (let k = 0; k < 4; k++) tone(330 - k * 24 + (kind === 'water' ? 130 : 0), 0.1, { vol: 0.13, to: 520 - k * 30, at: k * 0.075 });
    else { sfx.place(); return; }
    buzz([8, 30, 8]);
  },
  smash() { hush(0.35, { vol: 0.3, from: 6500, to: 2600, type: 'highpass' }); for (let k = 0; k < 9; k++) tone(1900 + Math.random() * 2600, 0.14, { vol: 0.06, at: Math.random() * 0.22 }); buzz([20, 20, 40]); },
  thud() { tone(120, 0.28, { vol: 0.5, to: 38 }); hush(0.14, { vol: 0.2, from: 700, to: 120 }); buzz(45); },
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
  no() { tone(170, 0.14, { type: 'square', vol: 0.06, to: 110 }); },
  match() { hush(0.35, { vol: 0.22, from: 3200, to: 900, type: 'bandpass' }); buzz(10); },
  catches() {
    if (!ctx || ctx.currentTime - lastCatch < 0.085) return;
    lastCatch = ctx.currentTime;
    hush(0.07, { vol: 0.05, from: 1500 + Math.random() * 1500, type: 'bandpass', q: 3 });
  },
  hiss() {
    if (!ctx || ctx.currentTime - lastHiss < 0.12) return;
    lastHiss = ctx.currentTime;
    hush(0.3, { vol: 0.07, from: 5200, to: 7600, type: 'highpass' });
  },
  boom(n, slow) {
    const size = Math.min(1, n / 190);
    const f = note(Math.min(step++, 19));
    tone(f, 0.24, { type: 'triangle', vol: 0.2, to: f * 1.01 });
    tone(f * 2, 0.16, { vol: 0.07 });
    tone(150 - 50 * size, 0.22 + 0.4 * size, { vol: 0.3 + 0.35 * size, to: 34 });
    hush(0.18 + 0.5 * size, { vol: 0.16 + 0.3 * size, from: slow ? 900 : 1900, to: 90 });
    buzz(14 + Math.round(40 * size));
  },
  hold() { hush(1.1, { vol: 0.05, from: 120, to: 700, type: 'bandpass', q: 5 }); },   // slow motion begins
  clank() { tone(210, 0.7, { type: 'square', vol: 0.07, to: 196 }); tone(317, 0.6, { type: 'triangle', vol: 0.12, to: 300 }); tone(533, 0.35, { vol: 0.08 }); },
  open() {
    tone(95, 1.0, { vol: 0.7, to: 26 });
    hush(1.2, { vol: 0.5, from: 2600, to: 70 });
    for (let k = 0; k < 16; k++) tone(1200 + Math.random() * 1800, 0.12, { vol: 0.045, at: 0.25 + k * 0.07 + Math.random() * 0.04 });
    buzz([70, 40, 130]);
  },
  won() { [0, 2, 3, 5].forEach((n, k) => { tone(note(n + 3), 0.4, { type: 'triangle', vol: 0.16, at: k * 0.09 }); tone(note(n + 3) / 2, 0.4, { vol: 0.09, at: k * 0.09 }); }); },
  star(k) { tone(note(6 + k * 2), 0.3, { type: 'triangle', vol: 0.18 }); tone(note(6 + k * 2) * 2, 0.2, { vol: 0.06 }); buzz(14); },
  lost() { tone(294, 0.2, { type: 'triangle', vol: 0.13, to: 262 }); tone(220, 0.4, { type: 'triangle', vol: 0.13, to: 165, at: 0.16 }); },
};
