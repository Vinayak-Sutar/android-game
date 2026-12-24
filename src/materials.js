// What every pixel in the world can be. Numbers only: colours live in view.js,
// so the world can be tested in Node without anything to draw on.

export const EMPTY = 0;
export const STONE = 1;    // level walls and stone pieces; big blasts chip it
export const WOOD = 2;     // solid, burns slowly, then is gone
export const OIL = 3;      // liquid, floats on water, burns fast
export const WATER = 4;    // liquid, puts out flames, keeps powder from firing
export const ICE = 5;      // solid, melts into water near heat
export const POWDER = 6;   // grain, falls and piles up, explodes
export const FIRE = 7;     // a flame, lives for a moment and rises
export const STEAM = 8;
export const SMOKE = 9;
export const GOLD = 10;    // grain, comes out of the vault
export const VAULT = 11;   // vault shell; `aux` says which vault
export const FUSE = 12;    // solid cord, carries fire at a steady pace
export const SCRAP = 13;   // grain, what is left of a vault
export const IRON = 14;    // solid, nothing breaks it
export const GAS = 15;     // rises, pools under ceilings, burns in a flash
export const SALT = 16;    // grain; fire does nothing to it, water sets it alight
export const COPPER = 17;  // solid, never burns, carries heat even under water
export const GLASS = 18;   // solid, fire does nothing; one good knock and it is all gone
export const HEAVY = 19;   // a weight: falls when nothing holds it, smashes glass
export const GATE = 20;    // slides open when its plate is pressed; `aux` says which
export const PLATE = 21;
export const KINDS = 22;

export const NAMES = ['empty', 'stone', 'wood', 'oil', 'water', 'ice', 'powder', 'fire',
  'steam', 'smoke', 'gold', 'vault', 'fuse', 'scrap', 'iron', 'gas', 'salt', 'copper', 'glass',
  'heavy', 'gate', 'plate'];

// The pieces a player can place. Every piece is one shape, never rotated.
// Shapes are drawn around a centre: disc(r), or box(w, h).
export const PIECES = {
  powder: { mat: POWDER, r: 7, label: 'Powder' },
  oil: { mat: OIL, r: 7, label: 'Oil' },
  water: { mat: WATER, r: 7, label: 'Water' },
  ice: { mat: ICE, w: 13, h: 13, label: 'Ice' },
  wood: { mat: WOOD, w: 33, h: 4, label: 'Wood' },
  stone: { mat: STONE, w: 27, h: 5, label: 'Stone' },
  gas: { mat: GAS, r: 7, label: 'Gas' },
  salt: { mat: SALT, r: 7, label: 'Firesalt' },
  copper: { mat: COPPER, w: 33, h: 4, label: 'Copper' },
  weight: { mat: HEAVY, w: 13, h: 10, label: 'Weight' },
};

/** Calls fn(x, y) for every cell of a piece centred on (cx, cy). */
export function eachPieceCell(kind, cx, cy, fn) {
  const p = PIECES[kind];
  if (p.r) {
    const rr = p.r * p.r + p.r;
    for (let y = -p.r; y <= p.r; y++) {
      for (let x = -p.r; x <= p.r; x++) if (x * x + y * y <= rr) fn(cx + x, cy + y);
    }
  } else {
    const x0 = cx - (p.w >> 1);
    const y0 = cy - (p.h >> 1);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) fn(x0 + x, y0 + y);
  }
}

export function pieceSize(kind) {
  const p = PIECES[kind];
  return p.r ? { w: p.r * 2 + 1, h: p.r * 2 + 1 } : { w: p.w, h: p.h };
}
