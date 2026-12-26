// The music: Raga Bhupali, an early night raga of five notes, S R G P D, played
// on real instruments. It is not a recording that goes round. The game performs
// it, the way a raga is unfolded: a vistar starts on Sa and lets in one new note
// at a time, up to the high Sa. Then comes a tune with a soft drum, and the way
// home. Each round picks other phrases, so it does not wear thin.
//
// A phrase is one bar of eight beats: a note, then :beats if more than one.
// A comma is the octave below, a quote the one above. - is silence. ~ slides in
// from the note before, R/G touches R on the way to G.

import { MARK, NOTES } from './music-map.js';
import { MUSIC } from './assets.js';
import { loadTape } from './tape.js';

const BEAT = 60 / 72;
const BAR = 8 * BEAT;
const VOLUME = 0.85;
const RATIO = { S: 1, R: 9 / 8, G: 5 / 4, P: 3 / 2, D: 5 / 3 };
const pitch = (n) => RATIO[n[0]] * 2 ** ((n.includes("'") ? 1 : 0) - (n.includes(',') ? 1 : 0));

/** What each stage may play. The note a stage is named after is the new one. */
export const PHRASES = {
  S: ['S:4 -:4', 'D, S:5 -:2', 'S:2 D, ~S:3 -:2', 'P, D, S:4 -:2'],
  R: ['S R:3 ~S:2 -:2', 'D, S R:2 S D, S:2', 'S:2 R ~S D,:2 S:2', 'R:3 S D, S:3'],
  G: ['S R G:4 -:2', 'G:2 R S R G:3', 'D, S R ~G:3 -:2', 'S R G R S:2 -:2', 'G R S R ~G:4', 'R/G:3 R S:2 -:2'],
  P: ['G P:3 ~G R S:2', 'S R G P:2 G:3', 'P ~G:3 R S:2 -', 'G R P ~G:3 -:2', 'S G:2 P G R S:2'],
  D: ['G P D:2 P G:3', 'P D P G:2 R S:2', 'G P D P:2 ~G:3', 'D ~P G:2 R G:3', 'S R G P D ~P:3'],
  high: ["G P D S':4 -", "P D S':2 D ~P:3", "S' ~D P G:3 -:2", "S':2 D P G R S:2"],
  top: ["D S' R' S':2 D P:2", "G' R' S':2 D S':3", "S' R'/G':2 R' S' D P:2"],         // the harp only
  home: ["S' D P G:2 R S:2", 'P ~G R:2 S:3 -', 'G R:2 D, S:4'],
};
/** The tune, always the same, so there is something to hum. */
export const TUNE = ['S R G:2 R S D,:2', 'S R G P G:2 R:2', 'G P D:2 P G R G', 'P G R S:3 -:2',
  "G P D S':3 D P", "S' D P G:3 -:2", 'P D P G R G R:2', 'G R D, S:3 -:2'];

const read = (text) => {
  let at = 0; let last = '';
  return text.split(' ').map((w) => {
    const [head, beats = 1] = w.split(':');
    const [touch, main] = head.includes('/') ? head.split('/') : ['', head.replace('~', '')];
    const n = { at, beats: +beats, note: main, from: touch || (head[0] === '~' ? last : ''), touch: !!touch };
    at += n.beats; last = main;
    return n;
  }).filter((n) => n.note !== '-');
};

// One round, bar by bar: [stage, who leads, drum 0 to 2]. About three minutes.
const ROUND = [
  ['S', 'flute', 0], ['S', 'flute', 0], ['R', 'flute', 0], ['R', 'harp', 0], ['G', 'harp', 0], ['G', 'flute', 0], ['G', 'harp', 0],
  ['P', 'flute', 0], ['P', 'harp', 1], ['P', 'flute', 1], ['D', 'harp', 1], ['D', 'flute', 1], ['D', 'harp', 1],
  ['high', 'flute', 1], ['top', 'harp', 2], ['high', 'harp', 2],
  ['tune', 'harp', 2], ['tune', 'harp', 2], ['tune', 'harp', 2], ['tune', 'harp', 2], ['tune', 'flute', 2], ['tune', 'flute', 2], ['tune', 'flute', 2], ['tune', 'flute', 2],
  ['home', 'harp', 1], ['home', 'flute', 0], ['', '', 0],
];
const DRUM = [
  [],
  [[0, 'dha', 0.5], [2, 'na', 0.3], [4, 'ke', 0.35], [6, 'na', 0.3]],
  [[0, 'dha', 0.65], [1, 'ti', 0.22], [2, 'na', 0.4], [3, 'ti', 0.2], [4, 'ke', 0.4], [5, 'ti', 0.2], [6, 'dhin', 0.5], [7, 'na', 0.3]],
];

let ctx = null;
let bus = null;
let on = true;
let tape = null;
let fetching = false;
let next = 0;                                  // when the next bar starts
let bar = 0;                                   // where in the round we are. It goes on after a break
let level = 0;
let quiet = 0;                                 // until when the music steps back
const bags = {};

async function fetchTape() {
  if (tape || fetching) return;
  fetching = true;
  try { tape = await loadTape(MUSIC, MARK); } catch { /* offline: tried again on the next start */ }
  fetching = false;
}

/** A new speaker to play on. */
export function attach(to) {
  ctx = to;
  bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(ctx.destination);                // past the squeeze of the effects, so bangs do not make it pump
  next = 0; level = 0; quiet = 0;
  if (on) fetchTape();
}
export function setMusic(yes) { on = yes; if (on && ctx) fetchTape(); }

/** Makes room for something that matters more. */
export function step(seconds) { if (ctx) quiet = Math.max(quiet, ctx.currentTime + seconds); }

/** Called on every frame. busy: something burns, so the music stays further back. */
export function playOn(busy) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const want = on && tape ? VOLUME * (t < quiet ? 0.35 : busy ? 0.65 : 1) : 0;
  if (want !== level) { bus.gain.setTargetAtTime(want, t, want < level ? 0.12 : 0.8); level = want; }
  if (!on || !tape) return;
  if (t > next + 0.5) next = t + 0.3;            // just started, or was away
  if (t > next - 0.8) { perform(next); next += BAR; bar = (bar + 1) % ROUND.length; }
}

function sound(name, t, vol, { from = 1, slide = 0, hold = 0 } = {}) {
  const [at, len] = NOTES[name];
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = tape.buffer;
  if (slide) {                                   // a meend: one breath, gliding from note to note
    src.playbackRate.setValueAtTime(from, t);
    src.playbackRate.setValueAtTime(from, t + slide * 0.35);
    src.playbackRate.linearRampToValueAtTime(1, t + slide);
  }
  g.gain.value = vol;
  if (hold && hold < len) g.gain.setTargetAtTime(0, t + hold, 0.11);
  src.connect(g).connect(bus);
  src.onended = () => g.disconnect();
  src.start(t, at + tape.lead, hold ? Math.min(len, hold + 0.7) : len);
}

/** Another phrase each time, until all have had their turn. */
function pick(stage) {
  const all = PHRASES[stage];
  const bag = bags[stage]?.length ? bags[stage] : (bags[stage] = all.map((_, k) => k));
  return all[bag.splice(Math.floor(Math.random() * bag.length), 1)[0]];
}

function perform(t0) {
  const [stage, who, drum] = ROUND[bar];
  const near = () => (Math.random() - 0.5) * 0.024;       // nobody plays like a clock
  const at = (beat) => Math.max(ctx.currentTime, t0 + beat * BEAT + near());
  const soft = () => 0.88 + Math.random() * 0.12;
  // The drone under it all: Pa, Sa, Sa, low Sa.
  for (let b = 0; b < 8; b++) sound(`lute ${['P,', 'S', 'S', 'S,'][b % 4]}`, at(b), (b % 4 ? 0.26 : 0.32) * soft());
  if (bar % 2 === 0) sound(`chime ${stage === 'G' || stage === 'tune' ? 'G' : bar % 4 ? 'P' : 'S'}`, at(0), 0.2);
  if (!stage) return;
  for (const [b, hit, v] of DRUM[drum]) sound(hit, at(b), v * soft());
  if (drum === 2 && Math.random() < 0.4) sound('ti', at(7.5), 0.14);
  if (drum === 2 && bar % 2 === 0) sound('manjira', at(0), 0.16);

  const notes = read(stage === 'tune' ? TUNE[bar - ROUND.findIndex((r) => r[0] === 'tune')] : pick(stage));
  for (const n of notes) {
    const t = at(n.at);
    const v = (n.beats > 1 ? 0.8 : 0.66) * soft();
    if (who === 'flute') {
      const from = n.from ? pitch(n.from) / pitch(n.note) : 1;
      sound(`flute ${n.note}`, t, v * 0.8, { from, slide: n.from ? (n.touch ? 0.16 : 0.3) : 0, hold: n.beats * BEAT - 0.04 });
    } else {
      if (n.touch) sound(`harp ${n.from}`, Math.max(ctx.currentTime, t - 0.1), v * 0.45);
      sound(`harp ${n.note}`, t, v);
    }
  }
  // Under the flute the harp keeps a slow broken Sa and Pa going.
  if (who === 'flute' && drum) for (const [b, n] of [[0.5, 'P,'], [2.5, 'S'], [4.5, 'P,'], [6.5, 'S']]) sound(`harp ${n}`, at(b), 0.2 * soft());
}
