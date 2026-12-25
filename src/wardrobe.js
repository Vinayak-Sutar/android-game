// Everything the hero can put on. Pictures are assets/w-<id>.webp, loaded when
// first needed. They are stand-ins until the painted parts arrive.
//
// wide: how wide it is worn, in head widths (body widths for outfits).
// up, side: nudges in head widths, for parts that sit higher or to one side.

export const SLOTS = [
  { id: 'hat', name: 'Hat' }, { id: 'face', name: 'Face' }, { id: 'neck', name: 'Neck' },
  { id: 'body', name: 'Outfit' }, { id: 'back', name: 'Back' },
];

export const PARTS = [
  { id: 'tophat', slot: 'hat', name: 'Top hat', wide: 0.95 },
  { id: 'crown', slot: 'hat', name: 'Crown', wide: 0.72 },
  { id: 'wizard', slot: 'hat', name: 'Wizard hat', wide: 1.05 },
  { id: 'shades', slot: 'face', name: 'Sunglasses', wide: 0.84 },
  { id: 'heromask', slot: 'face', name: 'Hero mask', wide: 0.9 },
  { id: 'scarf', slot: 'neck', name: 'Scarf', wide: 0.62 },
  { id: 'bowtie', slot: 'neck', name: 'Bow tie', wide: 0.36 },
  { id: 'supersuit', slot: 'body', name: 'Hero suit' },
  { id: 'tuxedo', slot: 'body', name: 'Tuxedo' },
  { id: 'cape', slot: 'back', name: 'Cape', wide: 0.95 },
  { id: 'jetpack', slot: 'back', name: 'Jetpack', wide: 1.12, up: 0.3 },
];
