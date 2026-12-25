// How the hero looks. The game always asks for the pictures 'flick-idle',
// 'flick-lit' and so on; what the player made of him is put behind those names.
//
// Flick, the mascot, comes in one painted colour. The others are worked out
// here from his pictures, so they cost no download. Parts from the wardrobe
// are then laid over each pose, where BONES says his head and body are.

import { POSES, pics, urlOf } from './assets.js';
import { redress } from './gl.js';
import { PARTS, SLOTS } from './wardrobe.js';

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

// Where things sit on him, in pixels of each picture. head: middle, radius,
// tilt in degrees. eyes: middle between them. neck: under the chin, with the
// body's tilt. body: the outline of his trunk, without arms and legs. turned:
// how much narrower his face is when he looks to the side.
const BONES = {
  idle: { head: [98, 96, 97, 0], eyes: [98, 118], neck: [98, 194, 0], body: [54, 186, 141, 186, 148, 230, 150, 262, 139, 285, 58, 285, 46, 262, 48, 230] },
  lit: { head: [104, 179, 90, 0], eyes: [104, 199], neck: [109, 270, 0], body: [68, 262, 148, 262, 160, 310, 163, 345, 152, 368, 66, 368, 57, 345, 60, 310] },
  win: { head: [138, 94, 98, 0], eyes: [138, 113], neck: [138, 193, 0], body: [94, 186, 182, 186, 192, 230, 197, 262, 186, 293, 92, 293, 80, 262, 84, 230] },
  lost: { head: [101, 96, 100, -5], eyes: [88, 128], neck: [107, 195, 0], body: [64, 190, 150, 190, 158, 230, 162, 262, 152, 290, 70, 290, 59, 262, 61, 230] },
  point: { head: [105, 102, 104, -11], eyes: [126, 107], turned: 0.92, neck: [124, 204, 0], body: [80, 194, 164, 190, 180, 240, 185, 275, 172, 306, 83, 306, 67, 275, 72, 240] },
  aim: { head: [152, 146, 90, -21], eyes: [174, 142], neck: [190, 236, -14], body: [157, 260, 200, 255, 243, 243, 260, 285, 262, 310, 247, 330, 178, 330, 161, 305, 157, 280] },
  throw: { head: [160, 162, 90, 4], eyes: [171, 177], neck: [122, 250, 16], body: [84, 256, 112, 270, 156, 284, 160, 300, 148, 332, 112, 350, 68, 348, 50, 330, 62, 296] },
  blow: { head: [126, 98, 100, 0], eyes: [162, 102], turned: 0.84, neck: [116, 200, 0], body: [74, 192, 160, 192, 170, 240, 172, 270, 161, 295, 73, 295, 59, 270, 62, 240] },
  worry: { head: [104, 100, 104, 0], eyes: [104, 116], neck: [104, 206, 0], body: [58, 196, 151, 196, 159, 240, 164, 275, 152, 309, 58, 309, 45, 275, 49, 240] },
  idea: { head: [227, 138, 103, 9], eyes: [207, 138], neck: [204, 240, 2], body: [158, 230, 246, 230, 255, 280, 259, 315, 247, 343, 163, 343, 145, 315, 148, 280] },
};
const RAD = Math.PI / 180;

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

const partPics = {};
const partOf = (id) => PARTS.find((p) => p.id === id);
export async function partPic(id) { return (partPics[id] ||= await load(`w-${id}`)); }

/** Where a part goes on a pose: middle, size and turn. */
function seat(part, img, b) {
  const [hx, hy, r, tilt] = b.head;
  const unit = 2 * r;
  let w = (part.wide ?? 1) * unit * (part.slot === 'face' ? b.turned ?? 1 : 1);
  let x; let y; let a = tilt * RAD;
  let h = (w * img.height) / img.width;
  // Along the tilt of the head: u to his left, v down.
  const from = (u, v) => [hx + u * Math.cos(a) - v * Math.sin(a), hy + u * Math.sin(a) + v * Math.cos(a)];
  const du = (part.side ?? 0) * unit; const dv = -(part.up ?? 0) * unit;
  if (part.slot === 'hat') [x, y] = from(du, -r * 0.36 - h / 2 + dv);        // its lower edge comes down over the forehead
  else if (part.slot === 'face') {
    [x, y] = b.eyes;
    x += du * Math.cos(a) - dv * Math.sin(a); y += du * Math.sin(a) + dv * Math.cos(a);
  } else if (part.slot === 'body') {
    const xs = b.body.filter((_, k) => !(k & 1)); const ys = b.body.filter((_, k) => k & 1);
    a = b.neck[2] * RAD;
    const [x0, x1, y1] = [Math.min(...xs), Math.max(...xs), Math.max(...ys)];
    x = (x0 + x1) / 2; w = (x1 - x0) * (part.wide ?? 1.06);
    const top = b.neck[1] - 8; y = (top + y1) / 2; h = (y1 - top) * 1.04;
  } else {
    const [nx, ny, t] = b.neck;
    a = t * RAD;
    // Round the neck it hangs down from the chin; on the back it starts there.
    x = nx + du; y = ny + dv + (part.slot === 'neck' ? h * 0.28 : h * 0.4);
  }
  return { x, y, w, h, a };
}

function outline(g, pts, dx, dy) {
  const at = (k) => { const n = pts.length / 2; const i = ((k + n) % n) * 2; return [pts[i] + dx, pts[i + 1] + dy]; };
  g.beginPath();
  for (let k = 0; k < pts.length / 2; k++) g[k ? 'lineTo' : 'moveTo'](...at(k));
  g.closePath();
}

/** One pose with parts on. The canvas grows evenly to both sides, and upwards. */
function dressed(base, pose, worn) {
  const b = BONES[pose];
  const on = worn.map(([part, img]) => ({ part, img, ...seat(part, img, b) }));
  let side = 0; let top = 0;
  for (const q of on) {
    if (q.part.slot === 'body') continue;
    const ex = Math.abs(Math.cos(q.a)) * q.w / 2 + Math.abs(Math.sin(q.a)) * q.h / 2;
    const ey = Math.abs(Math.sin(q.a)) * q.w / 2 + Math.abs(Math.cos(q.a)) * q.h / 2;
    side = Math.max(side, ex - q.x, q.x + ex - base.width); top = Math.max(top, ey - q.y);
  }
  side = Math.ceil(side); top = Math.ceil(top);
  const c = document.createElement('canvas');
  c.width = base.width + 2 * side; c.height = base.height + top;
  c.side = side; c.top = top;
  const g = c.getContext('2d');
  const lay = (q, to = g) => {
    to.save(); to.translate(q.x + side, q.y + top); to.rotate(q.a);
    to.drawImage(q.img, -q.w / 2, -q.h / 2, q.w, q.h); to.restore();
  };
  const each = (slot, fn) => { for (const q of on) if (q.part.slot === slot) fn(q); };
  each('back', (q) => lay(q));
  g.drawImage(base, side, top);
  each('body', (q) => {                          // cut to the shape of his trunk
    const t = document.createElement('canvas');
    t.width = c.width; t.height = c.height;
    const tg = t.getContext('2d');
    tg.save(); outline(tg, b.body, side, top); tg.clip(); lay(q, tg); tg.restore();
    tg.globalCompositeOperation = 'destination-in';
    tg.drawImage(base, side, top);
    g.drawImage(t, 0, 0);
  });
  if (on.some((q) => q.part.slot === 'neck' || q.part.slot === 'body')) {
    each('neck', (q) => lay(q));
    const [hx, hy, r] = b.head;                  // and his chin goes over it
    g.save(); g.beginPath(); g.arc(hx + side, hy + top, r * 1.01, 0, 7); g.clip(); g.drawImage(base, side, top); g.restore();
  }
  each('face', (q) => lay(q));
  each('hat', (q) => lay(q));
  return c;
}

/** His head and hat in a square, for the small round pictures. */
function portrait(pic, pose) {
  const [hx, hy, r] = BONES[pose].head;
  const c = document.createElement('canvas');
  c.width = c.height = 132;
  const s = 132 / (2.5 * r);
  const up = pic.top ? 0.22 * r : 0;
  c.getContext('2d').drawImage(pic, 66 - (hx + (pic.side || 0)) * s, 66 - (hy - up + (pic.top || 0)) * s, pic.width * s, pic.height * s);
  return c;
}

const load = (name) => new Promise((ok, fail) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => fail(new Error(`${name} did not load`));
  i.src = urlOf(name);
});

let own = null;                                // pose -> picture as painted
let links = [];                                // pictures made here, as links for the page

/** A picture as a link the page can use. */
async function linkOf(c) {
  if (c instanceof HTMLImageElement) return c.src;
  return URL.createObjectURL(await new Promise((ok) => { c.toBlob(ok); }));
}

let turn = 0;
/**
 * Puts a look on the hero, in the world and on the page. Returns false if
 * another look was picked while this one was being made.
 */
export async function wear({ dye, on = {} }) {
  const mine = ++turn;
  own ||= Object.fromEntries(POSES.map((p) => [p, pics[`flick-${p}`]]));
  const parts = SLOTS.map((s) => partOf(on[s.id])).filter(Boolean);
  // A part that will not load is left off: he can still play.
  const worn = (await Promise.all(parts.map(async (p) => [p, await partPic(p.id).catch(() => null)]))).filter((q) => q[1]);
  if (mine !== turn) return false;
  const d = DYES.find((q) => q.id === dye && q.to !== undefined);
  const set = {};
  for (const p of POSES) {
    set[p] = d && NECK[p] ? dyed(own[p], p, d) : own[p];
    if (worn.length) set[p] = dressed(set[p], p, worn);
  }
  // On the page: whole for the big pictures, and only his face for the small ones.
  const shown = [...document.querySelectorAll('img[data-pose]')];
  const now = {};
  await Promise.all([...new Set(shown.map((i) => i.dataset.pose))].map(async (p) => { now[p] = await linkOf(set[p]); }));
  await Promise.all(['idle', 'lost', 'idea', 'blow'].map(async (p) => { now[`face-${p}`] = await linkOf(portrait(set[p], p)); }));
  const made = Object.values(now).filter((u) => u.startsWith('blob:'));
  if (mine !== turn) { made.forEach((u) => URL.revokeObjectURL(u)); return false; }
  for (const p of POSES) pics[`flick-${p}`] = set[p];
  for (const [n, u] of Object.entries(now)) if (n.startsWith('face-')) document.documentElement.style.setProperty(`--${n}`, `url("${u}")`);
  for (const i of shown) {
    const p = i.dataset.pose; const bare = own[p];
    i.src = now[p];
    // A hat makes the picture taller, not Flick smaller.
    i.style.setProperty('--tall', set[p].height / bare.height);
    i.style.setProperty('--side', (set[p].side || 0) / bare.height);
  }
  redress();
  const old = links;
  links = made;
  setTimeout(() => old.forEach((u) => URL.revokeObjectURL(u)), 1000);
  return true;
}
