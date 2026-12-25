// Everything the hero can put on. Pictures are assets/w-<id>.webp, cut from the
// painted sheets by tools/make-art.py, and loaded when first needed.
//
// wide: how wide it is worn, in head widths (body widths for outfits).
// up, side: nudges in head widths, for parts that sit higher or to one side.

export const SLOTS = [
  { id: 'hat', name: 'Hat' }, { id: 'face', name: 'Face' }, { id: 'neck', name: 'Neck' },
  { id: 'body', name: 'Outfit' }, { id: 'back', name: 'Back' },
];

export const PARTS = [
  { id: 'tophat', slot: 'hat', name: 'Top hat', wide: 1.0, up: -0.03 },
  { id: 'crown', slot: 'hat', name: 'Crown', wide: 0.9 },
  { id: 'wizard', slot: 'hat', name: 'Wizard hat', wide: 1.25 },
  { id: 'pirate', slot: 'hat', name: 'Pirate hat', wide: 1.2, up: -0.08 },
  { id: 'cowboy', slot: 'hat', name: 'Cowboy hat', wide: 1.25 },
  { id: 'chef', slot: 'hat', name: 'Chef hat', wide: 1.05 },
  { id: 'viking', slot: 'hat', name: 'Viking helmet', wide: 1.3, up: -0.05 },
  { id: 'firehat', slot: 'hat', name: 'Fire helmet', wide: 1.15 },
  { id: 'miner', slot: 'hat', name: 'Miner helmet', wide: 1.1 },
  { id: 'propeller', slot: 'hat', name: 'Propeller cap', wide: 1.04, up: -0.18 },
  { id: 'beanie', slot: 'hat', name: 'Winter hat', wide: 1.08, up: -0.18 },
  { id: 'party', slot: 'hat', name: 'Party hat', wide: 0.6, up: 0.1 },
  { id: 'blond', slot: 'hat', name: 'Blond hair', wide: 1.2, up: -0.42 },
  { id: 'mohawk', slot: 'hat', name: 'Mohawk', wide: 1.06, up: -0.38 },
  { id: 'cone', slot: 'hat', name: 'Traffic cone', wide: 0.75, up: 0.04 },
  { id: 'bomb', slot: 'hat', name: 'Bomb cap', wide: 1.06, up: -0.18 },
  { id: 'shades', slot: 'face', name: 'Sunglasses', wide: 0.86 },
  { id: 'glasses', slot: 'face', name: 'Round glasses', wide: 0.88 },
  { id: 'heromask', slot: 'face', name: 'Hero mask', wide: 0.92 },
  { id: 'goggles', slot: 'face', name: 'Goggles', wide: 0.95 },
  { id: 'eyepatch', slot: 'face', name: 'Eye patch', wide: 0.9 },
  { id: 'moustache', slot: 'face', name: 'Moustache', wide: 0.6, up: -0.17 },
  { id: 'starglasses', slot: 'face', name: 'Star glasses', wide: 0.95 },
  { id: 'scarf', slot: 'neck', name: 'Scarf', wide: 0.62 },
  { id: 'bowtie', slot: 'neck', name: 'Bow tie', wide: 0.42 },
  { id: 'medal', slot: 'neck', name: 'Medal', wide: 0.36 },
  { id: 'bandana', slot: 'neck', name: 'Bandana', wide: 0.6 },
  { id: 'tuxedo', slot: 'body', name: 'Tuxedo' },
  { id: 'supersuit', slot: 'body', name: 'Hero suit' },
  { id: 'piratevest', slot: 'body', name: 'Pirate vest' },
  { id: 'firejacket', slot: 'body', name: 'Fire jacket' },
  { id: 'spacesuit', slot: 'body', name: 'Space suit' },
  { id: 'armour', slot: 'body', name: 'Armour' },
  { id: 'ninja', slot: 'body', name: 'Ninja' },
  { id: 'overalls', slot: 'body', name: 'Overalls' },
  { id: 'cape', slot: 'back', name: 'Cape', wide: 1.3, up: 0.26 },
  { id: 'jetpack', slot: 'back', name: 'Jetpack', wide: 1.25, up: 0.32 },
  { id: 'wings', slot: 'back', name: 'Wings', wide: 1.85, up: 0.56 },
  { id: 'dragonwings', slot: 'back', name: 'Dragon wings', wide: 1.85, up: 0.56 },
];
