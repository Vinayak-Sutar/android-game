// How the hero looks. The game always asks for the pictures 'flick-idle',
// 'flick-lit' and so on; whoever is chosen here is put behind those names.
//
// Flick, the mascot, comes in one painted colour. The others are worked out
// here from his pictures, so they cost no download.

import { HEROES, POSES, pics, urlOf } from './assets.js';
import { redress } from './gl.js';

/** to: the new hue of his red head. per: how far the yellow of the flame moves from it. */
export const DYES = [
  { id: 'red', name: 'Red', show: '#e8564f' },
  { id: 'blue', name: 'Blue', show: '#3f7ff0', to: 222, per: -0.75, sat: 1, val: 1 },
  { id: 'green', name: 'Green', show: '#37b85c', to: 140, per: -1, sat: 0.95, val: 0.88 },
  { id: 'gold', name: 'Gold', show: '#ffbf3a', to: 38, per: 0.35, sat: 1.05, val: 1.12 },
  { id: 'violet', name: 'Violet', show: '#a04be0', to: 276, per: 0.8, sat: 0.9, val: 1 },
  { id: 'white', name: 'White', show: '#d8f1ff', to: 200, per: 0.3, sat: 0.28, val: 1.22 },
];

// Where his head ends in each pose, as points across the picture: above the
// line is head and flame, below it is wood, which keeps its colour.
const NECK = {
  idle: [[0, 0.63], [1, 0.63]], win: [[0, 0.62], [1, 0.62]], point: [[0, 0.62], [1, 0.6]],
  blow: [[0, 0.62], [1, 0.62]], worry: [[0, 0.62], [1, 0.62]],
  idea: [[0, 0], [0.36, 0], [0.37, 0.4], [0.42, 0.5], [0.5, 0.575], [0.62, 0.62], [1, 0.62]],
  lit: [[0, 0.6], [0.15, 0.61], [0.24, 0.69], [0.76, 0.69], [0.85, 0.61], [1, 0.6]],
  aim: [[0, 0.72], [0.45, 0.68], [0.52, 0.655], [0.62, 0.62], [0.75, 0.55], [0.84, 0.42], [1, 0.4]],
  throw: [[0, 0.6], [0.18, 0.62], [0.3, 0.645], [0.45, 0.63], [0.62, 0.63], [0.8, 0.63], [1, 0.6]],
};
const BURNS = new Set(['lit', 'aim', 'throw']);

const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const along = (line, x) => {
  let k = 1;
  while (k < line.length - 1 && x > line[k][0]) k++;
  const [a, b] = [line[k - 1], line[k]];
  return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
};

function draw(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  return [c, g];
}

function dyed(img, pose, d) {
  const [c, g] = draw(img);
  const { width: w, height: h } = c;
  const px = g.getImageData(0, 0, w, h);
  const a = px.data;
  for (let x = 0; x < w; x++) {
    const neck = along(NECK[pose], x / w) * h;
    // Lamplight on his cheek is orange, not red.
    const top = pose === 'idea' ? 30 : 14;
    for (let y = 0; y < Math.min(h, neck + 0.008 * h); y++) {
      const i = (y * w + x) * 4;
      if (!a[i + 3]) continue;
      const R = a[i] / 255; const G = a[i + 1] / 255; const B = a[i + 2] / 255;
      const v = Math.max(R, G, B);
      const n = v - Math.min(R, G, B);
      if (n <= 0) continue;
      const s = n / v;
      let hue = v === R ? ((G - B) / n) * 60 : v === G ? ((B - R) / n) * 60 + 120 : ((R - G) / n) * 60 + 240;
      if (hue > 180) hue -= 360;
      if (hue <= -60 || hue >= 80) continue;
      const much = (BURNS.has(pose) ? ease(0.16, 0.32, s) : (1 - ease(top, top + 8, hue)) * ease(0.1, 0.24, s))
        * ease(0.16, 0.34, v) * (1 - ease(neck - 0.008 * h, neck + 0.008 * h, y));
      if (much <= 0) continue;
      const nh = (((d.to + Math.min(60, Math.max(0, hue)) * d.per) % 360) + 360) % 360 / 60;
      const ns = Math.min(1, s * d.sat);
      const nv = Math.min(1, v * d.val);
      const at = (k) => { const q = (k + nh) % 6; return nv - nv * ns * Math.max(0, Math.min(q, 4 - q, 1)); };
      a[i] = (R * (1 - much) + at(5) * much) * 255;
      a[i + 1] = (G * (1 - much) + at(3) * much) * 255;
      a[i + 2] = (B * (1 - much) + at(1) * much) * 255;
    }
  }
  g.putImageData(px, 0, 0);
  return c;
}

const load = (name) => new Promise((ok, fail) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => fail(new Error(`${name} did not load`));
  i.src = urlOf(name);
});

const own = {};                                // hero -> pose -> picture as painted
let links = [];                                // pictures made here, as links for the page

/** The pictures of a look, as links the page can use: { idle: 'blob:...', ... }. */
async function linksOf(set) {
  const out = {};
  await Promise.all(POSES.map(async (p) => {
    const c = set[p];
    if (c instanceof HTMLImageElement) { out[p] = c.src; return; }
    out[p] = URL.createObjectURL(await new Promise((ok) => { c.toBlob(ok); }));
  }));
  return out;
}

let turn = 0;
/**
 * Puts a look on the hero, in the world and on the page. Returns false if
 * another look was picked while this one was being made.
 */
export async function wear({ who, dye }) {
  const mine = ++turn;
  const hero = HEROES.find((h) => h.id === who) || HEROES[0];
  if (!own[hero.id]) {
    const got = await Promise.all(POSES.map((p) => load(`${hero.id}-${p}`)));
    own[hero.id] = Object.fromEntries(POSES.map((p, k) => [p, got[k]]));
  }
  const d = hero.dyes && DYES.find((q) => q.id === dye && q.show && q.to !== undefined);
  const set = {};
  for (const p of POSES) set[p] = d && NECK[p] ? dyed(own[hero.id][p], p, d) : own[hero.id][p];
  const now = await linksOf(set);
  const made = Object.values(now).filter((u) => u.startsWith('blob:'));
  if (mine !== turn) { made.forEach((u) => URL.revokeObjectURL(u)); return false; }
  for (const p of POSES) {
    pics[`flick-${p}`] = set[p];
    document.documentElement.style.setProperty(`--flick-${p}`, `url("${now[p]}")`);
  }
  for (const i of document.querySelectorAll('img[data-pose]')) i.src = now[i.dataset.pose];
  redress();
  const old = links;
  links = made;
  setTimeout(() => old.forEach((u) => URL.revokeObjectURL(u)), 1000);
  return true;
}
