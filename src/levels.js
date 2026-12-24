// The levels, as data. Each one draws its own scenery on a 120 x 180 board
// (x to the right, y down), and carries one setup that is known to win.
// tools/check-levels.mjs plays every one of them.
//
//   match   where the flame appears
//   tray    the pieces the player gets
//   par     pieces used for three stars
//   solution  one setup that wins (positions are multiples of 3)
//   nogo    [x, y, w, h] areas where nothing may be placed

import { EMPTY, STONE, WOOD, OIL, WATER, ICE, POWDER, FUSE, IRON } from './materials.js';

export const LEVELS = [
  {
    id: 1,
    name: 'Mind the gap',
    tip: 'Drag the powder into the gap. Then tap the match.',
    match: [12, 114],
    tray: ['powder'],
    par: 1,
    solution: [['powder', 57, 102]],
    draw(b) {
      b.rect(STONE, 0, 120, 120, 60);
      b.rect(EMPTY, 47, 120, 21, 5);
      b.fuse([12, 116], [12, 118], [47, 118], [47, 123]);
      b.fuse([66, 123], [66, 118], [77, 118], [77, 104], [86, 104], [86, 108]);
      b.rect(STONE, 81, 107, 3, 13);
      b.rect(POWDER, 84, 109, 8, 11);
      b.vault(92, 98, 24, 22, 110);
    },
  },
  {
    id: 2,
    name: 'Downhill',
    tip: 'Oil runs downhill and spreads out flat.',
    match: [6, 86],
    tray: ['oil'],
    par: 1,
    solution: [['oil', 24, 84]],
    draw(b) {
      b.rect(STONE, 0, 128, 120, 52);
      for (let x = 0; x < 34; x++) b.rect(STONE, x, 92 + x, 1, 40);
      b.rect(EMPTY, 34, 128, 50, 4);
      b.fuse([6, 88], [6, 94]);
      b.line(FUSE, 6, 94, 35, 123, 2);
      b.fuse([34, 122], [34, 130]);
      for (let x = 44; x < 92; x++) b.rect(STONE, x, 92 + ((x - 44) >> 2), 1, 5);
      b.fuse([82, 130], [82, 114], [87, 114], [87, 117]);
      b.rect(STONE, 84, 117, 2, 15);
      b.rect(POWDER, 86, 118, 6, 10);
      b.vault(92, 106, 24, 22, 110);
    },
  },
  {
    id: 3,
    name: 'Keep it dry',
    tip: 'Wet powder will not fire. Put a lid on it.',
    match: [6, 122],
    tray: ['stone', 'powder'],
    par: 2,
    solution: [['stone', 78, 93], ['powder', 24, 105]],
    draw(b) {
      b.rect(STONE, 0, 128, 109, 52);
      b.rect(STONE, 109, 172, 11, 8);
      b.rect(EMPTY, 17, 128, 18, 4);
      b.fuse([6, 124], [6, 126], [17, 126], [17, 130]);
      // The cord goes underground, below the drain, and up into the cup.
      // It lights the powder from the top, where the water lands.
      b.rect(EMPTY, 41, 128, 25, 14);
      b.rect(STONE, 66, 106, 6, 22);
      b.fuse([33, 128], [33, 146], [68, 146], [68, 115], [75, 115]);
      b.rect(POWDER, 72, 117, 13, 11);
      b.vault(85, 106, 24, 22, 110);
      b.rect(IRON, 59, 52, 3, 32);
      b.rect(IRON, 95, 52, 3, 32);
      b.rect(IRON, 59, 82, 39, 3);
      b.rect(EMPTY, 77, 82, 2, 3);
      b.rect(WATER, 62, 64, 33, 18);
    },
  },
  {
    id: 4,
    name: 'Ice wall',
    tip: 'Heat melts ice. Oil still burns on top of water.',
    match: [8, 122],
    tray: ['oil', 'oil'],
    par: 2,
    solution: [['oil', 39, 105], ['oil', 72, 105]],
    draw(b) {
      b.rect(STONE, 0, 128, 120, 52);
      b.rect(EMPTY, 30, 128, 52, 6);
      b.fuse([8, 124], [8, 126], [31, 126], [31, 132]);
      b.rect(ICE, 52, 100, 7, 34);
      b.rect(STONE, 46, 60, 19, 40);
      b.fuse([80, 131], [80, 112], [87, 112], [87, 116]);
      b.rect(STONE, 83, 115, 3, 13);
      b.rect(POWDER, 86, 117, 8, 11);
      b.vault(94, 106, 24, 22, 110);
    },
  },
  {
    id: 5,
    name: 'Slow bridge',
    tip: 'A plank bridges the drop, and burns slowly.',
    match: [6, 96],
    tray: ['wood', 'oil'],
    par: 2,
    solution: [['wood', 33, 99], ['oil', 72, 90]],
    draw(b) {
      b.rect(STONE, 0, 102, 24, 78);
      b.rect(STONE, 42, 102, 78, 78);
      b.rect(STONE, 24, 168, 18, 12);
      b.fuse([6, 98], [6, 100], [23, 100]);
      b.fuse([42, 100], [56, 100], [56, 105]);
      b.rect(EMPTY, 55, 102, 30, 5);
      b.fuse([83, 105], [83, 86], [89, 86], [89, 90]);
      b.rect(STONE, 85, 89, 3, 13);
      b.rect(POWDER, 88, 91, 6, 11);
      b.vault(94, 80, 24, 22, 110);
    },
  },
  {
    id: 6,
    name: 'Floodgate',
    tip: 'Burn the wooden gate and see what falls out.',
    match: [8, 74],
    tray: ['wood', 'oil'],
    par: 1,
    solution: [['wood', 57, 72]],
    draw(b) {
      b.rect(STONE, 0, 154, 120, 26);
      b.rect(STONE, 0, 80, 48, 6);
      b.fuse([8, 76], [8, 78], [48, 78]);
      b.rect(IRON, 52, 34, 3, 32);
      b.rect(IRON, 93, 34, 3, 32);
      b.rect(IRON, 52, 63, 44, 3);
      b.rect(WOOD, 64, 63, 14, 3);
      b.rect(OIL, 55, 50, 38, 13);
      b.rect(STONE, 64, 130, 3, 24);
      b.rect(POWDER, 67, 142, 14, 12);
      b.vault(81, 128, 28, 26, 90);
    },
  },
  {
    id: 7,
    name: 'Rise up',
    tip: 'Oil floats on water.',
    match: [8, 104],
    tray: ['water', 'oil'],
    par: 2,
    solution: [['water', 48, 99], ['oil', 48, 90]],
    draw(b) {
      b.rect(STONE, 0, 110, 36, 70);
      b.rect(STONE, 60, 110, 60, 70);
      b.rect(STONE, 36, 150, 24, 30);
      b.fuse([8, 106], [8, 108], [36, 108], [36, 140]);
      b.fuse([58, 140], [58, 94], [71, 94], [71, 98]);
      b.rect(STONE, 65, 97, 3, 13);
      b.rect(POWDER, 68, 99, 8, 11);
      b.vault(76, 86, 26, 24, 110);
    },
  },
  {
    id: 8,
    name: 'Thick door',
    tip: 'One bag only dents this door. Pack it close.',
    match: [8, 110],
    tray: ['powder', 'powder', 'oil'],
    par: 3,
    solution: [['oil', 36, 102], ['powder', 78, 90], ['powder', 78, 60]],
    draw(b) {
      b.rect(STONE, 0, 116, 120, 64);
      b.fuse([8, 112], [8, 114], [18, 114], [18, 119]);
      b.rect(EMPTY, 17, 116, 36, 4);
      b.fuse([51, 119], [51, 114], [60, 114]);
      b.rect(EMPTY, 60, 116, 24, 6);
      b.rect(POWDER, 60, 117, 24, 5);
      b.vault(84, 88, 32, 34, 780);
    },
  },
  {
    id: 9,
    name: 'Two at once',
    tip: 'One match. Two vaults.',
    match: [60, 62],
    tray: ['powder', 'wood', 'oil'],
    par: 2,
    solution: [['powder', 33, 93], ['wood', 81, 102]],
    draw(b) {
      b.rect(STONE, 0, 150, 120, 30);
      b.rect(STONE, 50, 70, 21, 5);
      b.rect(STONE, 57, 75, 7, 75);
      b.fuse([60, 64], [60, 68], [48, 68], [48, 102], [44, 102], [44, 107]);
      b.fuse([60, 68], [71, 68], [71, 102]);
      b.rect(STONE, 12, 104, 45, 8);
      b.rect(EMPTY, 22, 104, 24, 4);
      b.fuse([44, 102], [44, 107]);
      b.fuse([22, 107], [22, 102], [7, 102], [7, 115], [35, 115], [35, 137]);
      b.rect(POWDER, 30, 138, 10, 12);
      b.rect(STONE, 40, 134, 3, 16);
      b.vault(4, 126, 26, 24, 110);
      b.rect(STONE, 91, 104, 19, 8);
      b.fuse([91, 102], [111, 102], [111, 115], [85, 115], [85, 137]);
      b.rect(POWDER, 80, 138, 10, 12);
      b.rect(STONE, 77, 134, 3, 16);
      b.vault(90, 126, 26, 24, 110);
    },
  },
  {
    id: 10,
    name: 'The big one',
    tip: 'Use whatever you like.',
    match: [6, 32],
    tray: ['oil', 'powder', 'wood', 'ice', 'stone', 'water'],
    par: 3,
    solution: [['powder', 39, 27], ['oil', 78, 75], ['wood', 33, 129]],
    draw(b) {
      // Top shelf: a gap to fill.
      b.rect(STONE, 0, 38, 98, 7);
      b.rect(EMPTY, 28, 38, 22, 5);
      b.fuse([6, 34], [6, 36], [28, 36], [28, 42]);
      b.fuse([48, 42], [48, 36], [100, 36], [100, 80]);
      // Middle shelf: a wall of ice.
      b.rect(STONE, 18, 82, 102, 7);
      b.rect(EMPTY, 46, 82, 50, 5);
      b.fuse([100, 80], [94, 80], [94, 86]);
      b.rect(STONE, 58, 45, 12, 17);
      b.rect(ICE, 62, 62, 4, 25);
      b.fuse([57, 80], [14, 80], [14, 128]);
      // Bottom: a drop, then far too much powder.
      b.rect(STONE, 0, 130, 24, 50);
      b.rect(STONE, 42, 130, 78, 50);
      b.rect(STONE, 24, 172, 18, 8);
      b.fuse([14, 128], [23, 128]);
      b.fuse([42, 128], [54, 128], [54, 104], [62, 104]);
      b.rect(STONE, 56, 106, 3, 24);
      b.rect(POWDER, 59, 106, 19, 24);
      b.vault(78, 98, 40, 32, 700);
    },
  },
];
