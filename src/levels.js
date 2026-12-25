// The levels, as data. Each one draws its own scenery on a 120 x 180 board
// (x to the right, y down), and carries one setup that is known to win.
// tools/check-levels.mjs plays every one of them.
//
//   match   where the flame appears
//   tip     what Flick says: a riddle, never the answer
//   hint    the first, free hint. After that, hints show pieces of `solution`
//   tray    the pieces the player gets, some of them no use at all
//   par     pieces used for three stars
//   solution  one setup that wins (positions are multiples of 3), in order

import {
  EMPTY, STONE, WOOD, OIL, WATER, ICE, POWDER, FUSE, IRON, GAS, SALT, COPPER, GLASS, HEAVY,
} from './materials.js';

/** How most levels end: a cord at (x, y - 2) up and over into a small charge
 *  against a vault standing on the floor y. dir -1 builds it to the left. */
function end(b, x, y, dir = 1, hp = 110) {
  const at = (dx, w) => (dir > 0 ? x + dx : x + 2 - dx - w);
  const X = (dx) => x + dx * dir;
  b.fuse([x, y - 2], [x, y - 16], [X(9), y - 16], [X(9), y - 12]);
  b.rect(STONE, at(4, 3), y - 13, 3, 13);
  b.rect(POWDER, at(7, 8), y - 11, 8, 11);
  b.vault(at(15, 24), y - 22, 24, 22, hp);
}

/** A vault walled in on the floor y, its face at x. The only way in is a cord
 *  that shows at the face, at height `at`, and runs through the rock. */
function sealed(b, x, y, at = y - 3, hp = 110) {
  b.rect(STONE, x, y - 34, 120 - x, 40);
  b.rect(POWDER, x + 6, y - 11, 8, 11);
  b.vault(x + 14, y - 22, 24, 22, hp);
  if (at === y - 3) b.fuse([x, at], [x + 5, at]); else b.fuse([x, at], [x + 3, at], [x + 3, y - 3], [x + 5, y - 3]);
}

const ALL = [
  {
    name: 'Mind the gap',
    tip: 'Something is missing in the middle. Drag it in, then tap me!',
    hint: 'The cord has to be joined up. Fill the gap with powder.',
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
    name: 'Downhill',
    tip: "I can't get down there. What can?",
    hint: 'Oil runs to the lowest place it can find. Pour it at the top of the slope.',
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
    name: 'Slow bridge',
    tip: 'Two gaps, two pieces. Which goes where?',
    hint: 'One gap has no floor, so only something stiff will stay there.',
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
    name: 'Leap',
    tip: 'Nothing burns in mid-air. So how do I get over?',
    hint: 'A blast reaches further than a flame. Set one off close to the edge.',
    match: [8, 106],
    tray: ['oil', 'stone', 'powder'],
    par: 1,
    solution: [['powder', 39, 90]],
    draw(b) {
      b.rect(STONE, 0, 110, 49, 70); b.rect(STONE, 56, 110, 64, 70); b.rect(STONE, 49, 172, 7, 8);
      b.fuse([8, 106], [8, 108], [22, 108], [22, 116], [44, 116], [44, 108]);
      b.fuse([51, 103], [58, 103], [58, 108], [80, 108]); end(b, 80, 110);
    },
  },
  {
    name: 'Floodgate',
    tip: 'All that oil upstairs, and only a wooden floor under it.',
    hint: "Make a way for me to reach the wood in the tank's floor.",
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
    name: 'Keep it dry',
    tip: 'That tank is about to leak. Wet powder never fires.',
    hint: 'The powder by the vault needs a roof. The gap on the left needs filling.',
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
    name: 'Ice wall',
    tip: "A wall of ice. Good thing I'm the hot one.",
    hint: 'Burning oil melts ice, and goes on burning on top of the water.',
    match: [8, 122],
    tray: ['oil', 'oil'],
    par: 2,
    solution: [['oil', 39, 105], ['oil', 72, 105]],
    draw(b) {
      b.rect(STONE, 0, 128, 120, 52);
      b.rect(EMPTY, 30, 128, 52, 6);
      b.fuse([8, 124], [8, 126], [31, 126], [31, 132]);
      b.rect(ICE, 52, 100, 7, 34);
      b.rect(STONE, 46, 0, 19, 100);
      b.fuse([80, 131], [80, 112], [87, 112], [87, 116]);
      b.rect(STONE, 83, 115, 3, 13);
      b.rect(POWDER, 86, 117, 8, 11);
      b.vault(94, 106, 24, 22, 110);
    },
  },
  {
    name: 'Rise up',
    tip: 'The cords end too high for a puddle.',
    hint: 'Oil floats. Put something under it.',
    match: [8, 104],
    tray: ['oil', 'powder', 'water'],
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
    name: 'Thirsty crow',
    tip: "Plenty of oil down there. It's just too low.",
    hint: 'A thirsty crow once dropped pebbles in a jug. Whatever sinks lifts the oil.',
    match: [8, 96],
    tray: ['ice', 'stone', 'stone', 'water'],
    par: 3,
    solution: [['stone', 60, 60], ['stone', 60, 75], ['water', 60, 60]],
    draw(b) {
      b.rect(STONE, 0, 100, 40, 80); b.rect(STONE, 80, 100, 40, 80); b.rect(STONE, 40, 150, 40, 30); b.rect(OIL, 40, 118, 40, 32);
      b.fuse([8, 96], [8, 98], [40, 98], [40, 108]); b.fuse([78, 108], [78, 98], [80, 98]); end(b, 80, 100);
    },
  },
  {
    name: 'Wet plank',
    tip: 'A bridge is a bridge. Or is it?',
    hint: "Wet wood won't burn. Metal doesn't have to burn.",
    match: [8, 96],
    tray: ['wood', 'copper'],
    par: 1,
    solution: [['copper', 57, 81]],
    draw(b) {
      b.rect(STONE, 0, 100, 120, 80); b.rect(WATER, 51, 100, 15, 16); b.fuse([8, 96], [8, 100], [46, 100]); b.fuse([69, 100], [80, 100], [80, 98]); end(b, 80, 100);
    },
  },
  {
    name: 'Deep water',
    tip: 'See the metal feet at the bottom of the pit?',
    hint: 'Heat runs along copper, even under water. Join the two feet.',
    match: [8, 86],
    tray: ['wood', 'oil', 'copper'],
    par: 1,
    solution: [['copper', 57, 75]],
    draw(b) {
      b.rect(STONE, 0, 90, 120, 90); b.rect(EMPTY, 36, 90, 40, 60); b.rect(WATER, 36, 102, 40, 48);
      // Copper down inside both walls, ending in a foot on the floor of the pit.
      b.rect(COPPER, 30, 90, 3, 60); b.rect(COPPER, 30, 146, 15, 4);
      b.rect(COPPER, 80, 89, 3, 61); b.rect(COPPER, 67, 146, 16, 4);
      b.fuse([8, 86], [8, 88], [32, 88]); end(b, 80, 90);
    },
  },
  {
    name: 'Wait for it',
    tip: 'The cord by the leak is soaking wet. Not for ever, though.',
    hint: 'The tank runs dry in the end. Take the slow way and arrive late.',
    match: [8, 86],
    tray: ['oil', 'wood'],
    par: 1,
    solution: [['wood', 48, 75]],
    draw(b) {
      b.rect(STONE, 0, 90, 88, 14); b.rect(STONE, 0, 150, 88, 30); b.rect(STONE, 88, 176, 32, 4); b.rect(STONE, 92, 61, 28, 89);
      b.rect(IRON, 76, 30, 3, 31); b.rect(IRON, 112, 30, 3, 31); b.rect(IRON, 76, 58, 39, 3); b.rect(EMPTY, 90, 58, 2, 3); b.rect(WATER, 79, 48, 33, 10);
      b.rect(EMPTY, 34, 90, 27, 9); b.fuse([8, 86], [8, 88], [34, 88], [34, 97]); b.fuse([59, 97], [59, 88], [88, 88], [88, 148], [60, 148]); end(b, 60, 150, -1);
    },
  },
  {
    name: 'Light air',
    tip: "There's nothing to walk on. Look up.",
    hint: 'Gas is lighter than air. A roof can hold it.',
    match: [6, 106],
    tray: ['oil', 'gas'],
    par: 1,
    solution: [['gas', 48, 96]],
    draw(b) {
      b.rect(STONE, 14, 70, 71, 5); b.rect(STONE, 14, 75, 3, 6); b.rect(STONE, 82, 75, 3, 6);
      b.rect(STONE, 0, 110, 34, 70); b.rect(STONE, 66, 110, 54, 70); b.rect(STONE, 34, 172, 32, 8);
      b.fuse([6, 106], [6, 108], [22, 108], [22, 77]); b.fuse([76, 77], [76, 108], [80, 108]); end(b, 80, 110);
    },
  },
  {
    name: 'Backwards',
    tip: 'The pale stuff ignores me. Something else upsets it.',
    hint: 'Firesalt bursts into flame when it gets wet. Where will the water end up?',
    match: [6, 60],
    tray: ['powder', 'salt'],
    par: 1,
    solution: [['salt', 66, 105]],
    draw(b) {
      b.rect(STONE, 0, 120, 120, 60); b.rect(EMPTY, 42, 120, 34, 12); b.rect(STONE, 0, 66, 38, 5); b.fuse([6, 60], [6, 64], [42, 64], [42, 69], [58, 69]);
      b.rect(IRON, 46, 40, 3, 26); b.rect(IRON, 76, 40, 3, 26); b.rect(IRON, 46, 66, 33, 3); b.rect(ICE, 52, 66, 6, 3); b.rect(WATER, 49, 56, 27, 10);
      b.fuse([74, 128], [74, 118], [80, 118]); end(b, 80, 120);
    },
  },
  {
    name: 'Shut the lid',
    tip: 'Whoever built this roof left a hole in it.',
    hint: 'Cover the hole first. Then let the gas up.',
    match: [6, 111],
    tray: ['oil', 'gas', 'stone'],
    par: 2,
    solution: [['stone', 48, 60], ['gas', 48, 99]],
    draw(b) {
      b.rect(STONE, 14, 78, 71, 5); b.rect(EMPTY, 43, 78, 12, 5); b.rect(STONE, 14, 83, 3, 6); b.rect(STONE, 82, 83, 3, 6);
      b.rect(STONE, 0, 115, 120, 65); b.rect(EMPTY, 30, 115, 38, 30); b.rect(WATER, 30, 121, 38, 24);
      b.fuse([6, 111], [6, 113], [22, 113], [22, 85]); b.fuse([76, 85], [76, 113], [80, 113]); end(b, 80, 115);
    },
  },
  {
    name: 'Floor and ceiling',
    tip: 'One cord ends low, the next one starts high.',
    hint: 'One of your pieces spreads along the water, another along the ceiling.',
    match: [6, 111],
    tray: ['wood', 'gas', 'oil'],
    par: 2,
    solution: [['oil', 36, 102], ['gas', 63, 93]],
    draw(b) {
      b.rect(STONE, 0, 115, 120, 65); b.rect(EMPTY, 24, 115, 47, 30); b.rect(WATER, 24, 122, 47, 23);
      b.rect(STONE, 36, 60, 49, 5); b.rect(STONE, 36, 65, 3, 6); b.rect(STONE, 82, 65, 3, 6);
      b.fuse([6, 111], [6, 113], [24, 113], [24, 120]); b.fuse([46, 120], [46, 67]); b.fuse([76, 67], [76, 113], [80, 113]); end(b, 80, 115);
    },
  },
  {
    name: 'Kettle',
    tip: 'That firesalt is thirsty, and nobody can reach it.',
    hint: 'Steam is water too. Fill the pan, and heat it from below.',
    match: [6, 136],
    tray: ['oil', 'water', 'wood'],
    par: 2,
    solution: [['wood', 36, 126], ['water', 63, 120]],
    draw(b) {
      b.rect(STONE, 0, 140, 120, 40); b.rect(EMPTY, 28, 140, 16, 32); b.rect(EMPTY, 52, 140, 24, 10);
      b.rect(COPPER, 44, 140, 4, 14); b.rect(COPPER, 44, 150, 32, 4); b.fuse([6, 136], [6, 140], [26, 140]);
      b.rect(STONE, 48, 66, 4, 64); b.rect(STONE, 76, 100, 44, 40);
      // The niche: a shelf of firesalt under a roof, open to the shaft on the left.
      b.rect(STONE, 59, 100, 21, 6); b.rect(STONE, 55, 66, 25, 26); b.rect(STONE, 78, 92, 2, 2);
      for (let k = 0; k < 16; k++) b.rect(SALT, 62 + k, 99 - Math.min(k, 7), 1, 1 + Math.min(k, 7));
      b.fuse([78, 94], [78, 98], [80, 98]); end(b, 80, 100);
    },
  },
  {
    name: 'Loose ends',
    tip: 'I burn the rope. You think about the rest.',
    hint: 'The drain drinks all the water. Cover it, and have firesalt waiting at the far end.',
    match: [10, 20],
    tray: ['salt', 'stone', 'powder'],
    par: 2,
    solution: [['stone', 42, 114], ['salt', 69, 111]],
    draw(b) {
      b.rect(STONE, 0, 26, 38, 4); b.fuse([10, 20], [10, 24], [42, 24], [42, 40]); b.block(HEAVY, 36, 41, 14, 10, true);
      b.rect(IRON, 30, 72, 3, 22); b.rect(IRON, 52, 72, 3, 22); b.rect(GLASS, 33, 91, 19, 3); b.rect(WATER, 33, 82, 19, 9);
      b.rect(STONE, 0, 130, 120, 50); b.rect(STONE, 76, 124, 44, 10); b.rect(EMPTY, 32, 130, 21, 42); b.rect(STONE, 22, 108, 4, 22); b.rect(EMPTY, 60, 130, 16, 8);
      b.fuse([74, 134], [74, 122], [80, 122]); end(b, 80, 124);
    },
  },
  {
    name: 'Thick door',
    tip: 'This door laughs at one bag.',
    hint: 'Pile both bags against the door, then lead the fire to them.',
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
    name: 'Softly',
    tip: 'You put things down gently. Glass only breaks from a fall.',
    hint: "Hold the weight up with something that won't be there for long.",
    match: [6, 46],
    tray: ['copper', 'wood', 'weight'],
    par: 2,
    solution: [['wood', 51, 30], ['weight', 51, 21]],
    draw(b) {
      b.rect(STONE, 0, 50, 40, 6); b.rect(STONE, 62, 50, 20, 6); b.fuse([6, 46], [6, 50], [38, 50]);
      b.rect(IRON, 38, 84, 3, 24); b.rect(IRON, 62, 84, 3, 24); b.rect(GLASS, 41, 105, 21, 3); b.rect(WATER, 41, 96, 21, 9);
      b.rect(STONE, 0, 130, 120, 50); b.rect(EMPTY, 36, 130, 40, 8); b.rect(STONE, 76, 124, 44, 10); b.rect(SALT, 60, 130, 14, 8); b.rect(SALT, 66, 126, 8, 4);
      b.fuse([74, 134], [74, 122], [80, 122]); end(b, 80, 124);
    },
  },
  {
    name: 'Two at once',
    tip: 'One match. Two vaults.',
    hint: 'Fire can run both ways at once. The left gap has a floor, the right one does not.',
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
    name: 'Pay the toll',
    tip: "That plate wants something heavy. What's heavy in here?",
    hint: 'Gold is heavy. Open the first vault, and have something waiting under the tank.',
    match: [4, 74],
    tray: ['oil', 'powder', 'salt'],
    par: 2,
    solution: [['oil', 15, 69], ['salt', 96, 132]],
    draw(b) {
      b.rect(STONE, 0, 80, 60, 14); b.rect(EMPTY, 10, 80, 13, 10); b.fuse([4, 74], [4, 78], [10, 78], [10, 84]); b.fuse([21, 84], [21, 78]); end(b, 21, 80);
      b.rect(STONE, 0, 150, 120, 30); b.rect(EMPTY, 90, 150, 17, 8);
      b.rect(IRON, 86, 60, 3, 24); b.rect(IRON, 108, 60, 3, 24); b.rect(WATER, 89, 75, 19, 6); b.plate(66, 150, 16, [89, 81, 19, 3]);
      b.fuse([90, 154], [88, 154], [88, 166], [58, 166], [58, 148]); end(b, 58, 150, -1);
    },
  },
  {
    name: 'Clockwork',
    tip: 'Think it through backwards, from the vault to me.',
    hint: 'Metal crosses the water. The weight opens the tank. Firesalt does the rest.',
    match: [4, 56],
    tray: ['wood', 'copper', 'salt', 'powder'],
    par: 2,
    solution: [['copper', 39, 45], ['salt', 21, 114]],
    draw(b) {
      b.rect(STONE, 0, 60, 72, 8); b.rect(STONE, 28, 60, 21, 16); b.rect(WATER, 31, 60, 15, 12); b.fuse([4, 56], [4, 60], [27, 60]); b.fuse([49, 60], [82, 60], [82, 70]);
      b.block(HEAVY, 76, 71, 14, 10, true); b.rect(STONE, 0, 130, 120, 50); b.plate(75, 130, 16, [11, 100, 17, 3]);
      b.rect(IRON, 8, 84, 3, 20); b.rect(IRON, 28, 84, 3, 20); b.rect(WATER, 11, 93, 17, 7); b.rect(EMPTY, 10, 130, 20, 8); b.rect(STONE, 30, 124, 40, 8);
      b.fuse([28, 134], [28, 122], [32, 122]); end(b, 32, 124);
    },
  },
  {
    name: 'The big one',
    tip: 'Everything you know, all in one room.',
    hint: 'Powder on the top shelf, oil by the ice, wood at the bottom.',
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
  // ---- From here on there is something to do while it burns. ----
  {
    name: 'After the rain',
    tip: "You can still drop things once I'm lit. And rain never lasts.",
    hint: 'Light me first. When the water stops falling, lay the plank before I get there.',
    match: [6, 40],
    tray: ['wood'],
    live: true,
    solution: [],
    moves: [[330, 'drop', 'wood', 57, 99]],
    draw(b) {
      b.rect(STONE, 0, 46, 26, 5); b.rect(STONE, 0, 78, 14, 5); b.rect(STONE, 0, 110, 45, 70); b.rect(STONE, 69, 110, 51, 70); b.rect(STONE, 45, 174, 24, 6);
      b.fuse([6, 40], [6, 44], [28, 44], [28, 76], [6, 76], [6, 108], [44, 108]);
      b.rect(IRON, 42, 40, 3, 24); b.rect(IRON, 70, 40, 3, 24); b.rect(IRON, 42, 62, 31, 3); b.rect(EMPTY, 56, 62, 2, 3); b.rect(WATER, 45, 51, 25, 11);
      b.fuse([69, 108], [80, 108]); end(b, 80, 110);
    },
  },
  {
    name: 'Not yet',
    tip: 'That tap is yours. Tap it. But the trench has a leak.',
    hint: 'Open the oil too early and it all drains away. Wait until the fire is close.',
    match: [8, 62],
    tray: [],
    live: true,
    solution: [],
    moves: [[190, 'tap', 0]],
    draw(b) {
      b.rect(STONE, 0, 68, 24, 5); b.rect(STONE, 0, 110, 120, 70); b.fuse([8, 62], [8, 66], [26, 66], [26, 108], [38, 108], [38, 116]);
      b.rect(EMPTY, 38, 110, 36, 8); b.fuse([38, 108], [38, 116]); b.rect(EMPTY, 47, 118, 2, 54); b.rect(EMPTY, 34, 150, 44, 22); b.rect(WOOD, 38, 110, 4, 8);
      b.valve(57, 82, OIL, 330, 3); b.fuse([72, 116], [72, 108], [80, 108]); end(b, 80, 110);
    },
  },
  {
    name: 'Going up',
    tip: 'I burn down there. The next cord is up here. Hmm.',
    hint: 'Fire climbs anything that burns, even oil that is still falling.',
    match: [8, 90],
    tray: [],
    live: true,
    solution: [],
    moves: [[205, 'tap', 0]],
    draw(b) {
      b.rect(STONE, 0, 96, 36, 84); b.rect(STONE, 52, 96, 68, 84); b.rect(STONE, 36, 140, 16, 40);
      b.fuse([8, 90], [8, 94], [34, 94], [34, 138]); b.rect(WOOD, 36, 135, 5, 5); b.valve(43, 58, OIL, 500, 3);
      b.rect(STONE, 50, 70, 24, 4); b.fuse([48, 68], [78, 68], [78, 94], [80, 94]); end(b, 80, 96);
    },
  },
  {
    name: 'Big breath',
    tip: 'So close! If only somebody could blow me across.',
    hint: 'Wait until the wooden post burns, then tap the bellows.',
    match: [8, 104],
    tray: [],
    live: true,
    solution: [],
    moves: [[230, 'tap', 0]],
    draw(b) {
      b.rect(STONE, 0, 110, 50, 70); b.rect(STONE, 74, 110, 46, 70); b.rect(STONE, 50, 174, 24, 6);
      b.fuse([8, 104], [8, 108], [44, 108]); b.rect(WOOD, 44, 92, 4, 18); b.rect(STONE, 26, 84, 12, 3); b.bellows(38, 96, 1, 44, 15);
      b.fuse([74, 88], [74, 108], [80, 108]); end(b, 80, 110);
    },
  },
  {
    name: 'Fire break',
    tip: 'I run both ways at once. One of them is a very bad idea.',
    hint: 'If that weight falls, the powder gets wet. Pour water on the upper cord just as the fire reaches it.',
    match: [8, 14],
    tray: ['water'],
    live: true,
    solution: [],
    moves: [[165, 'drop', 'water', 54, 6]],
    draw(b) {
      b.rect(STONE, 0, 20, 18, 5); b.fuse([8, 14], [8, 18], [61, 18], [61, 58], [88, 58], [88, 64]); b.block(HEAVY, 82, 65, 14, 10, true);
      // Roofs over the bad cord: only its upright stretch can be reached from above.
      b.rect(STONE, 24, 14, 20, 4); b.rect(STONE, 24, 6, 3, 12); b.rect(STONE, 63, 36, 3, 18); b.rect(STONE, 63, 54, 57, 4);
      b.rect(IRON, 74, 90, 3, 14); b.rect(IRON, 98, 90, 3, 14); b.rect(GLASS, 77, 101, 21, 3); b.rect(WATER, 77, 91, 21, 10);
      b.rect(STONE, 0, 136, 120, 44); b.rect(STONE, 74, 132, 46, 10); b.rect(EMPTY, 28, 136, 34, 12);
      b.fuse([20, 18], [20, 132], [14, 132], [14, 152], [68, 152], [68, 130], [76, 130]); end(b, 76, 132);
    },
  },
  {
    name: 'Hot air',
    tip: 'There is a hole in the roof, and everything light goes up it.',
    hint: 'Open the gas before I get up there. Once it burns, blow the flames past the hole.',
    match: [6, 104],
    tray: [],
    live: true,
    solution: [],
    moves: [[60, 'tap', 0], [215, 'tap', 1]],
    draw(b) {
      b.rect(STONE, 4, 44, 50, 5); b.rect(STONE, 4, 49, 3, 6); b.rect(STONE, 68, 44, 38, 5); b.rect(STONE, 103, 49, 3, 6);
      b.rect(STONE, 0, 126, 120, 54); b.rect(STONE, 0, 110, 18, 16);
      b.fuse([6, 104], [6, 108], [12, 108], [12, 51], [36, 51]); b.valve(44, 118, GAS, 460, 2);
      b.bellows(33, 58, 1, 50, 17); b.fuse([80, 50], [80, 124]); end(b, 80, 126);
    },
  },
  // ---- The clock tower: Flick himself goes flying. ----
  {
    name: 'Flick!',
    tip: 'My name is {name}. So: pull me back, and let go!',
    hint: 'Pull down and to the left. The further you pull, the further the spark flies.',
    match: [16, 98],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 380, -560]],
    draw(b) {
      b.rect(STONE, 0, 104, 34, 76); b.rect(STONE, 34, 172, 40, 8); b.rect(STONE, 48, 90, 8, 84); b.rect(STONE, 62, 116, 58, 64);
      b.rect(EMPTY, 66, 116, 24, 5); b.rect(POWDER, 66, 117, 24, 4); b.rect(POWDER, 80, 110, 10, 7); b.vault(90, 99, 24, 22, 110);
    },
  },
  {
    name: 'Off the wall',
    tip: 'I bounce. Did you know that? I found out the hard way.',
    hint: 'You cannot hit it straight on. Throw at the far wall and let the spark come back.',
    match: [16, 50],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 300, -400]],
    draw(b) {
      b.rect(STONE, 0, 56, 28, 124); b.rect(STONE, 28, 76, 50, 6); b.rect(STONE, 72, 60, 6, 22); b.rect(STONE, 112, 20, 8, 160); b.rect(STONE, 28, 130, 92, 50);
      b.rect(EMPTY, 62, 130, 12, 4); b.rect(POWDER, 62, 131, 12, 3); b.rect(POWDER, 54, 122, 10, 12); b.rect(EMPTY, 54, 130, 8, 4); b.rect(POWDER, 54, 122, 8, 12);
      b.vault(30, 112, 24, 22, 110);
    },
  },
  {
    name: 'Fair shares',
    tip: 'Two dry trenches, one tap, and a tray that tips.',
    hint: 'Fill one side, tip the tray, then fill the other. Both must be wet before I arrive.',
    match: [6, 60],
    tray: [],
    live: true,
    solution: [],
    moves: [[45, 'tap', 0], [115, 'tap', 1]],
    draw(b) {
      b.rect(STONE, 0, 66, 10, 5); b.fuse([6, 60], [6, 64], [12, 64], [12, 112], [16, 112], [16, 118]);
      b.rect(STONE, 0, 114, 120, 66); b.rect(EMPTY, 16, 114, 20, 6); b.rect(EMPTY, 50, 114, 20, 6);
      b.fuse([16, 112], [16, 118]); b.fuse([34, 118], [34, 112], [50, 112], [50, 118]); b.fuse([68, 118], [68, 112], [74, 112]);
      b.valve(43, 58, OIL, 280, 2); b.tilt(43, 80, 13, 1); end(b, 74, 114);
    },
  },
  {
    name: 'Air mail',
    tip: 'I can throw over a wall. Round a corner? Not without help.',
    hint: 'Throw over the wall. As the spark drops past the bellows, tap them.',
    match: [12, 98],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 220, -560], [128, 'tap', 0]],
    draw(b) {
      b.rect(STONE, 0, 104, 30, 76); b.rect(STONE, 28, 62, 6, 118); b.rect(STONE, 34, 84, 30, 5); b.rect(STONE, 34, 158, 30, 22);
      b.vault(34, 136, 24, 22, 110); b.rect(POWDER, 58, 144, 2, 14); b.rect(WOOD, 60, 89, 4, 69); b.rect(STONE, 64, 176, 56, 4); b.rect(WATER, 64, 168, 34, 8);
      b.rect(STONE, 98, 138, 22, 38); b.bellows(98, 120, -1, 40, 58);
    },
  },
  {
    name: 'Snip',
    tip: 'That gate will not open by itself. Something heavy, please.',
    hint: 'First spark: the cord that holds the weight. Second spark: through the open gate.',
    match: [14, 78],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 300, -540], [260, 'throw', 440, -100]],
    draw(b) {
      b.rect(STONE, 0, 84, 26, 96); b.rect(STONE, 26, 140, 94, 40); b.rect(STONE, 40, 8, 26, 5); b.fuse([52, 13], [52, 46]); b.block(HEAVY, 46, 47, 14, 10, true);
      b.plate(44, 140, 18, [84, 100, 3, 24]); b.rect(STONE, 82, 60, 38, 40); b.rect(STONE, 84, 124, 36, 16);
      b.rect(POWDER, 87, 120, 9, 4); b.rect(POWDER, 90, 112, 6, 8); b.vault(96, 102, 22, 22, 90);
    },
  },
  {
    name: 'Grand opening',
    tip: 'Taps, trays, wind and me. The whole orchestra.',
    hint: 'Tip the tray before you open the tap. Light the oil, let the post catch, then blow.',
    match: [12, 44],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[45, 'tap', 1], [55, 'tap', 0], [130, 'throw', 260, -200], [330, 'tap', 2]],
    draw(b) {
      b.rect(STONE, 0, 50, 22, 5); b.valve(48, 40, OIL, 300, 2); b.tilt(48, 66, 13, -1);
      b.rect(STONE, 0, 110, 72, 70); b.rect(EMPTY, 20, 110, 24, 60); b.rect(EMPTY, 52, 110, 16, 5);
      b.rect(WOOD, 68, 94, 4, 21); b.rect(STONE, 72, 0, 4, 88); b.rect(STONE, 44, 88, 14, 3); b.bellows(56, 101, 1, 38, 15);
      b.rect(STONE, 72, 174, 14, 6); b.rect(STONE, 86, 110, 34, 70); b.rect(POWDER, 86, 96, 8, 14); b.vault(94, 86, 24, 24, 110);
    },
  },
  // ---- More of Flick, all over the game. ORDER below says where each one goes. ----
  {
    name: 'Cold storage',
    tip: 'So much powder, and all of it up there. Rude.',
    hint: 'Fire at the powder is wasted up there. Throw the first spark at the ice.',
    match: [14, 110],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 370, -540], [260, 'throw', 250, -100]],
    draw(b) {
      b.rect(STONE, 0, 116, 28, 64); b.rect(STONE, 28, 150, 92, 30);
      b.rect(IRON, 42, 38, 3, 30); b.rect(IRON, 68, 38, 3, 30); b.rect(ICE, 45, 66, 23, 2); b.rect(POWDER, 45, 52, 23, 14);
      b.rect(STONE, 38, 138, 3, 12); b.vault(62, 128, 24, 22, 100);
    },
  },
  {
    name: 'Slick',
    tip: 'I am not a swimmer. But some things float.',
    hint: 'Pour the oil on the water first. Then throw a spark at the oil.',
    match: [14, 82],
    tray: ['oil'],
    sparks: 3,
    solution: [['oil', 42, 108]],
    moves: [[50, 'throw', 250, -200]],
    draw(b) {
      b.rect(STONE, 0, 88, 26, 92); b.rect(STONE, 26, 142, 94, 38); b.rect(WATER, 26, 120, 56, 22);
      sealed(b, 82, 120, 117); b.rect(STONE, 82, 120, 38, 30); b.rect(STONE, 66, 86, 5, 30); b.rect(STONE, 66, 86, 20, 5);
    },
  },
  {
    name: 'Thin air',
    tip: 'Nothing to hit up there. Nothing at all. Yet.',
    hint: 'Light me with a tap, open the gas and let it gather under the roof. Then throw high.',
    match: [14, 118],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[30, 'tap', 0], [230, 'throw', 250, -640]],
    draw(b) {
      b.rect(STONE, 0, 124, 30, 56); b.rect(STONE, 30, 150, 90, 30); b.rect(STONE, 28, 54, 56, 5); b.rect(STONE, 28, 59, 3, 9);
      sealed(b, 82, 104, 61); b.rect(STONE, 82, 54, 38, 20); b.fuse([82, 61], [85, 61], [85, 101], [87, 101]);
      b.valve(58, 142, GAS, 420, 2);
    },
  },
  {
    name: 'Bottle',
    tip: 'Nice bottle. Shame if something happened to it.',
    hint: 'The oil has to come down. Hit the powder beside the glass, not the oil.',
    match: [14, 50],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 172, -90]],
    draw(b) {
      b.rect(STONE, 0, 56, 26, 124); b.rect(STONE, 26, 136, 94, 44); b.rect(EMPTY, 46, 136, 36, 6);
      b.rect(IRON, 58, 56, 3, 25); b.rect(IRON, 78, 56, 3, 25); b.rect(GLASS, 58, 81, 23, 3); b.rect(OIL, 61, 68, 17, 13);
      b.rect(STONE, 38, 91, 20, 3); b.rect(POWDER, 42, 84, 14, 7);
      sealed(b, 82, 142); b.rect(STONE, 72, 129, 10, 5);
    },
  },
  {
    name: 'Skylight',
    tip: 'Glass roof. I only tickle glass.',
    hint: 'The weight can break it. Cut its cord, then throw the next spark in through the hole.',
    match: [14, 70],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 330, -520], [240, 'throw', 325, -100]],
    draw(b) {
      b.rect(STONE, 0, 76, 26, 104); b.rect(STONE, 26, 140, 94, 40);
      b.rect(STONE, 56, 6, 30, 5); b.fuse([70, 11], [70, 40]); b.block(HEAVY, 64, 41, 14, 10, true);
      b.rect(STONE, 50, 98, 5, 42); b.rect(GLASS, 55, 98, 33, 3); b.rect(STONE, 88, 98, 32, 6);
      b.rect(STONE, 81, 130, 3, 10); b.rect(POWDER, 84, 129, 8, 11); b.vault(92, 118, 24, 22, 110);
    },
  },
  {
    name: 'Both ways',
    tip: 'One in front of me, one behind me. I can turn round, you know.',
    hint: 'Pull to the right to throw to the left. One spark for each side.',
    match: [60, 78],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 100, -300], [90, 'throw', -100, -300]],
    draw(b) {
      b.rect(STONE, 0, 132, 120, 48); b.rect(STONE, 48, 84, 24, 48);
      b.rect(STONE, 79, 120, 3, 12); b.rect(POWDER, 82, 121, 11, 11); b.vault(93, 110, 24, 22, 110);
      b.rect(STONE, 38, 120, 3, 12); b.rect(POWDER, 27, 121, 11, 11); b.vault(3, 110, 24, 22, 110);
    },
  },
  {
    name: 'Doorstop',
    tip: 'Put it down gently, they said. Since when are we gentle?',
    hint: 'Light me first. Then drop the weight from high above the glass, and throw through the gate.',
    match: [14, 78],
    tray: ['weight'],
    sparks: 3,
    solution: [],
    moves: [[40, 'drop', 'weight', 54, 60], [170, 'throw', 440, -100]],
    draw(b) {
      b.rect(STONE, 0, 84, 26, 96); b.rect(STONE, 26, 140, 94, 40);
      b.rect(STONE, 40, 104, 4, 36); b.rect(STONE, 64, 104, 4, 36); b.rect(GLASS, 44, 112, 20, 3);
      b.plate(45, 140, 18, [84, 100, 3, 24]); b.rect(STONE, 82, 60, 38, 40); b.rect(STONE, 84, 124, 36, 16);
      b.rect(POWDER, 87, 120, 9, 4); b.rect(POWDER, 90, 112, 6, 8); b.vault(96, 102, 22, 22, 90);
    },
  },
  {
    name: 'Warm handle',
    tip: 'No way in for me. But who says I have to go in?',
    hint: 'Copper carries heat through a wall. Iron does not care.',
    match: [14, 60],
    tray: [],
    sparks: 2,
    solution: [],
    moves: [[50, 'throw', 300, 0]],
    draw(b) {
      b.rect(STONE, 0, 66, 26, 114); b.rect(STONE, 26, 150, 94, 30); b.rect(STONE, 82, 60, 38, 90);
      b.rect(IRON, 56, 76, 32, 4); b.rect(IRON, 56, 70, 4, 6);
      b.rect(WATER, 26, 138, 56, 12); b.rect(COPPER, 48, 126, 44, 4); b.rect(COPPER, 48, 122, 4, 4);
      b.rect(POWDER, 88, 115, 8, 11); b.vault(96, 104, 22, 22, 100);
    },
  },
  {
    name: 'Three strings',
    tip: 'One spark. Three cords. No pressure.',
    hint: 'Start at the vault and follow its cord back with your finger.',
    match: [12, 96],
    tray: [],
    sparks: 1,
    solution: [],
    moves: [[50, 'throw', 170, -120]],
    draw(b) {
      b.rect(STONE, 0, 102, 22, 78); b.rect(STONE, 50, 0, 70, 180); b.rect(STONE, 22, 174, 28, 6);
      for (const y of [60, 102, 144]) b.rect(STONE, 42, y + 3, 8, 4);
      b.fuse([44, 60], [60, 60], [60, 30], [106, 30], [106, 38]);
      b.fuse([44, 102], [58, 102], [58, 78], [76, 78], [76, 64]);
      b.fuse([44, 144], [66, 144], [66, 120], [110, 120], [110, 94], [89, 94], [89, 69]);
      b.rect(POWDER, 86, 58, 8, 11); b.vault(94, 47, 24, 22, 110);
    },
  },
  {
    name: 'Served',
    tip: 'That order is going to the wrong table. Waiter!',
    hint: 'Light me and tip the tray to the right before you melt the ice. Then light the oil by the vault.',
    match: [14, 100],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[40, 'tap', 0], [60, 'throw', 370, -540], [320, 'throw', 230, -100]],
    draw(b) {
      b.rect(STONE, 0, 106, 26, 74); b.rect(STONE, 26, 150, 94, 30);
      b.rect(IRON, 42, 40, 3, 18); b.rect(IRON, 68, 40, 3, 18); b.rect(ICE, 45, 56, 23, 2); b.rect(OIL, 45, 49, 23, 7);
      b.tilt(54, 88, 13, -1); b.rect(STONE, 52, 132, 4, 18); sealed(b, 82, 150); b.rect(STONE, 73, 136, 9, 5);
    },
  },
  {
    name: 'High dive',
    tip: 'Down there? All the way? Fine. Watch this.',
    hint: 'Throw hard at the far wall. The spark does the rest on its way down.',
    match: [14, 24],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 500, -200]],
    draw(b) {
      b.rect(STONE, 0, 30, 24, 6); b.rect(STONE, 0, 60, 84, 6); b.rect(STONE, 112, 0, 8, 180); b.rect(STONE, 34, 104, 78, 6);
      b.rect(STONE, 0, 160, 112, 20); b.fuse([34, 102], [50, 102]); b.fuse([32, 102], [32, 158], [36, 158]); end(b, 36, 160);
    },
  },
  {
    name: 'High tide',
    tip: 'That cord is out of my reach. For now.',
    hint: 'Do not light the oil yet. First melt the ice, and let the water lift it.',
    match: [14, 104],
    tray: [],
    sparks: 3,
    solution: [],
    moves: [[50, 'throw', 370, -540], [520, 'throw', 258, -158]],
    draw(b) {
      b.rect(STONE, 0, 110, 26, 70); b.rect(STONE, 26, 126, 30, 54); b.rect(STONE, 56, 156, 64, 24);
      b.rect(IRON, 42, 34, 3, 28); b.rect(IRON, 68, 34, 3, 28); b.rect(ICE, 45, 60, 23, 2); b.rect(WATER, 45, 40, 23, 20);
      b.rect(OIL, 56, 153, 26, 3); sealed(b, 82, 156, 136); b.rect(STONE, 70, 122, 12, 9);
    },
  },
];

/**
 * The order they are played in, by their place in the list above. A level keeps
 * that number as its `key` for good: stars and hints are saved under it, and
 * chance in its world is drawn from it, so moving a level changes nothing in it.
 * Flick throws in 17 of them, at least twice in every place.
 */
const ORDER = [
  1, 2, 31, 3, 4, 47, 5, 6,
  7, 8, 37, 9, 10, 32, 11, 12,
  13, 14, 44, 15, 16, 38, 17, 18,
  19, 20, 40, 21, 22, 41, 23, 24,
  25, 26, 39, 27, 28, 34, 29, 30,
  45, 33, 42, 35, 46, 43, 48, 36,
];
export const LEVELS = ORDER.map((key) => Object.assign(ALL[key - 1], { key }));
LEVELS.forEach((l, k) => {
  l.id = k + 1;
  if (l.moves) l.par = l.solution.length + l.moves.length;    // three stars: no move wasted
});
