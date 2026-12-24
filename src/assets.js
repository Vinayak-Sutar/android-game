// Every picture the game loads, made by tools/make-art.py and make-extra-art.py.
// update.js also reads this list, so a force refresh renews the pictures too.

export const SPRITES = [
  'vault', 'vault-hurt', 'vault-open', 'vault-door', 'coin1', 'coin2', 'coin3',
  'flick-idle', 'flick-lit', 'flick-win', 'flick-lost',
  'p-powder', 'p-oil', 'p-water', 'p-ice', 'p-wood', 'p-stone', 'p-gas', 'p-salt', 'p-copper', 'p-weight',
];
export const TEXTURES = ['rock', 'mats'];
export const PAGES = ['logo', 'star', 'bar', 'gem', 'bg-bank', 'bg-ice', 'bg-lab', 'bg-gold'];

export const urlOf = (name) => new URL(`../assets/${name}.webp`, import.meta.url).href;
export const ALL = [...SPRITES, ...TEXTURES, ...PAGES].map(urlOf);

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
