// Every picture the game loads, made from art/ by tools/make-art.py, and the
// sounds, made by tools/make-sfx.py and make-music.py. update.js also reads this list, so a force
// refresh renews them too.

import { STAMP } from './sfx-map.js';
import { STAMP as TUNED } from './music-map.js';
import { PARTS } from './wardrobe.js';

/** Flick's poses, each a picture 'flick-<pose>'. */
export const POSES = ['idle', 'lit', 'win', 'lost', 'aim', 'throw', 'point', 'worry', 'idea', 'blow'];

export const SPRITES = [
  'vault', 'vault-hurt', 'vault-open', 'vault-door', 'coin1', 'coin2', 'coin3',
  'flick-idle', 'flick-lit', 'flick-win', 'flick-lost', 'flick-aim', 'flick-throw', 'flick-point', 'flick-worry', 'flick-idea',
  'p-powder', 'p-oil', 'p-water', 'p-ice', 'p-wood', 'p-stone', 'p-gas', 'p-salt', 'p-copper', 'p-weight',
  'g-wheel', 'g-pipe', 'g-bellows', 'g-bellows2', 'g-tray', 'g-hinge',
];
/**
 * How each place is built. size: cells to a wall tile. edge: which ledge runs
 * along the tops, high cells tall, the first skip of them left out (its ragged top).
 */
export const PLACES = {
  bank: { size: 52, edge: 'bank', high: 5, skip: 0.3, tint: [1.25, 1.2, 1.3] },
  ice: { size: 60, edge: 'ice', high: 7, skip: 0.9, tint: [0.8, 0.86, 0.95] },
  lab: { size: 60, edge: 'lab', high: 7.4, skip: 0.7, tint: [1.15, 1.15, 1.15] },
  gold: { size: 64, edge: 'gold', high: 5, skip: 0.1, tint: [1.2, 1.15, 1.3] },
  boiler: { size: 56, edge: 'boiler', high: 5.4, skip: 0.2, tint: [1.15, 1.05, 1.0] },
  clock: { size: 56, edge: 'bank', high: 5, skip: 0.3, tint: [0.7, 0.8, 1.2] },
};
export const TEXTURES = ['rock', 'mats', 'mats2', 'fx', 'flow', 'wall-scorch',
  ...Object.keys(PLACES).map((p) => `wall-${p}`), ...new Set(Object.values(PLACES).map((p) => `edge-${p.edge}`))];
export const PAGES = ['logo', 'star', 'bar', 'gem', 'bg-bank', 'bg-ice', 'bg-lab', 'bg-gold', 'bg-boiler', 'bg-clock',
  'flick-blow', 'ui-ribbon', 'ui-red', 'ui-round', 'ui-square', 'ui-glove', 'ui-glass', 'ui-lock'];

export const urlOf = (name) => new URL(`../assets/${name}.webp`, import.meta.url).href;
export const SOUNDS = new URL(`../assets/sfx.mp3?v=${STAMP}`, import.meta.url).href;
export const MUSIC = new URL(`../assets/music.mp3?v=${TUNED}`, import.meta.url).href;
export const ALL = [...[...SPRITES, ...TEXTURES, ...PAGES, ...PARTS.map((p) => `w-${p.id}`)].map(urlOf), SOUNDS, MUSIC];

export const pics = {};

/** Loads everything. onStep(done, total) for a progress bar. */
export async function loadAll(onStep = () => {}) {
  const names = [...SPRITES, ...TEXTURES, ...PAGES];
  let done = 0;
  await Promise.all(names.map((name) => new Promise((ok, fail) => {
    const i = new Image();
    i.onload = () => { pics[name] = i; onStep(++done, names.length); ok(); };
    i.onerror = () => fail(new Error(`${name} did not load`));
    i.src = urlOf(name);
  })));
}
