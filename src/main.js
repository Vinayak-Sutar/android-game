// The game itself: screens, the setup / run / result flow, and the clock.

import { LEVELS } from './levels.js';
import { createSim, step, fork, addPiece, pourStep, failReason, W, H } from './sim.js';
import { PIECES, POWDER } from './materials.js';
import { loadAll, urlOf } from './assets.js';
import * as view from './view.js';
import { setupInput } from './input.js';
import { sfx, wake, setMuted } from './audio.js';
import { rewarded } from './ads.js';
import { BUILD, BUILT, latestBuild, hardRefresh } from './update.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'boomvault.save.2';
const UNLOCK_ALL = true;    // for testing: every level is open. Set to false before release.

// --- saved progress ------------------------------------------------------------

// tries: lit per level, to see where testers get stuck. hints: pieces shown.
const save = { stars: {}, open: 1, muted: false, tries: {}, hints: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE) || '{}')); } catch { /* start fresh */ }
function keep() { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* private mode */ } }
setMuted(save.muted);

// --- state -----------------------------------------------------------------------

let mode = 'title';         // title | setup | run | lost | won
let level = LEVELS[0];
let sim = createSim(level);
let paused = false;
let fails = 0;
let time = 0;
// Slow motion and the camera, both in real seconds.
const slow = { rate: 1, want: 1, until: 0, next: 0, zoom: 1 };

const game = {
  get level() { return level; },
  pieces: [],
  get sim() { return sim; },
  canEdit: () => mode === 'setup' && !paused,
  changed() { rebuild(); drawTray(); },
  picked() { wake(); sfx.pick(); },
  settled,
  /** Let go over the board: the last piece is still in the air, and pours. */
  dropped(world) {
    sim = fork(world);
    addPiece(sim, game.pieces.at(-1), game.pieces.length);
    pouring = 1;
    sfx.drop(game.pieces.at(-1).kind);
    if (PIECES[game.pieces.at(-1).kind].r) view.pop(game.pieces.at(-1));
    drawTray();
  },
  refused(onBoard) { if (onBoard) sfx.no(); else sfx.tap(); },
  tapMatch() { light(); },
  tapBoard() { if (mode === 'lost') again(); },
};
const input = setupInput(game);

let pouring = 0;             // frames since a piece was let go, 0 = all at rest

// The board with the current pieces at rest. Kept, so lighting it or trying
// again does not pour everything a second time.
let rest = null;
const restKey = () => level.id + JSON.stringify(game.pieces);
function settled() {
  if (!rest || rest.key !== restKey()) rest = { key: restKey(), s: createSim(level, game.pieces) };
  return rest.s;
}

function rebuild() {
  sim = fork(settled());
  pouring = 0;
}

/** Runs the last dropped piece down, faster and faster, until it is at rest. */
function pour() {
  const n = Math.min(7, 1 + (pouring++ >> 2));
  for (let k = 0; k < n; k++) {
    if (pourStep(sim)) continue;
    pouring = 0;
    // Gas let go in the open is gone. Back in the tray with it.
    if (!sim.own.includes(game.pieces.length)) {
      const { kind } = game.pieces.pop();
      rebuild();
      drawTray();
      sfx.no();
      tip(kind === 'gas' ? 'Whoops, it floated away. Here, take another.' : 'That one got lost. Here, take another.');
      return;
    }
    rest = { key: restKey(), s: fork(sim) };
    return;
  }
}

// --- the tray --------------------------------------------------------------------

// Slots are built once per level and only restyled after that: a slot must not
// be swapped out from under the finger that is dragging from it.
function buildTray() {
  $('tray').replaceChildren(...level.tray.map((kind) => {
    const b = document.createElement('div');
    b.className = 'slot';
    b.dataset.kind = kind;
    const c = document.createElement('img');
    c.src = urlOf(`p-${kind}`);
    c.alt = '';
    const t = document.createElement('span');
    t.textContent = PIECES[kind].label;
    b.append(c, t);
    b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24"><path d="M9 5L4 10l5 5M4 10h10a5 5 0 010 10h-3"/></svg>');
    return b;
  }));
}

function drawTray() {
  const tray = $('tray');
  const out = game.pieces.map((p) => p.kind);
  const placed = out.length;
  if (input.ghost) out.push(input.ghost.kind);
  tray.className = `${['', 'few', 'few', 'few', 'four'][level.tray.length] || 'many'}${mode === 'setup' ? '' : ' locked'}`;
  for (const slot of tray.children) {
    const at = out.indexOf(slot.dataset.kind);
    slot.classList.toggle('used', at >= 0);
    slot.classList.toggle('placed', at >= 0 && at < placed);
    if (at >= 0) out[at] = null;
  }
  const go = $('go');
  go.className = mode === 'setup' ? '' : 'again';
  go.textContent = mode === 'setup' ? 'Light' : mode === 'run' ? 'Stop' : 'Retry';
  if (mode === 'lost' || (mode === 'setup' && game.pieces.length === level.tray.length)) go.classList.add('pulse');
  document.body.classList.toggle('lost', mode === 'lost');
  $('reset').disabled = mode === 'setup' && !placed;
  $('ask').disabled = mode === 'run' || mode === 'won';
}

function tip(text, bad) {
  const say = $('say');
  if ($('tip').textContent !== text) { say.classList.remove('hop'); void say.offsetWidth; say.classList.add('hop'); }
  $('tip').textContent = text;
  say.classList.toggle('bad', !!bad);
}

// --- flow -------------------------------------------------------------------------

function show(id) {
  document.body.classList.toggle('front', id === 'title' || id === 'levels');
  for (const s of ['title', 'levels', 'pause', 'win', 'hint']) $(s).classList.toggle('on', s === id);
}

function calm() {
  Object.assign(slow, { rate: 1, want: 1, until: 0, next: 0, zoom: 1 });
  view.cam.zoom = 1;
  view.clearFx();
}

const room = (id) => { $('room').style.backgroundImage = `url(${urlOf(`bg-${id}`)})`; };

function load(id) {
  level = LEVELS.find((l) => l.id === id) || LEVELS[0];
  game.pieces = [];
  fails = 0;
  mode = 'setup';
  paused = false;
  calm();
  rebuild();
  show(null);
  $('name').innerHTML = `<b>${level.id}</b>${level.name}`;
  room(view.worldOf(level.id).id);
  tip(level.tip);
  for (const id of ['ask', 'after-hint']) $(id).classList.remove('pulse');
  buildTray();
  drawTray();
  fit();
}

function light() {
  if (mode !== 'setup' || paused) return;
  wake();
  input.drop();
  rebuild();
  mode = 'run';
  save.tries[level.id] = (save.tries[level.id] || 0) + 1;
  keep();
  sfx.start();
  sfx.tap();
  drawTray();
}

function again() {
  calm();
  mode = 'setup';
  rebuild();
  show(null);
  tip(level.tip);
  drawTray();
}

function lose() {
  mode = 'lost';
  fails++;
  for (const id of ['ask', 'after-hint']) $(id).classList.toggle('pulse', fails >= 2);
  // Stuck players may move on.
  $('after-skip').hidden = fails < 4 || level.id === LEVELS.length;
  sfx.lost();
  tip(failReason(sim), true);
  drawTray();
}

function win() {
  mode = 'won';
  drawTray();
  const used = game.pieces.length;
  const stars = used <= level.par ? 3 : used === level.par + 1 ? 2 : 1;
  save.stars[level.id] = Math.max(save.stars[level.id] || 0, stars);
  save.open = Math.max(save.open, Math.min(LEVELS.length, level.id + 1));
  keep();
  const mine = sim;
  const later = (ms, fn) => setTimeout(() => { if (sim === mine && mode === 'won') fn(); }, ms);
  later(2900, () => {
    sfx.won();
    for (const s of $('stars').children) s.className = '';
    $('wininfo').textContent = `${used} piece${used === 1 ? '' : 's'}`
      + (stars < 3 ? `. Three stars with ${level.par}.` : level.par < level.tray.length ? '. Nobody needs the rest.' : '.');
    $('win').querySelector('[data-act=next]').textContent = level.id === LEVELS.length ? 'Levels' : 'Next';
    show('win');
    for (let k = 0; k < stars; k++) later(280 + k * 260, () => { $('stars').children[k].className = 'on'; sfx.star(k); });
  });
}

const LOCK = '<svg viewBox="0 0 24 24"><path d="M6 10V8a6 6 0 0112 0v2h1a1 1 0 011 1v9a2 2 0 01-2 2H6a2 2 0 01-2-2v-9a1 1 0 011-1zm3 0h6V8a3 3 0 00-6 0z"/></svg>';
const starRow = (n) => [1, 2, 3].map((k) => `<img src="${urlOf('star')}" alt="" class="${k > n ? 'off' : ''}">`).join('');

function levelList() {
  mode = 'title';
  $('total').textContent = `${LEVELS.reduce((a, l) => a + (save.stars[l.id] || 0), 0)}/${LEVELS.length * 3}`;
  $('places').replaceChildren(...view.WORLDS.map((w) => {
    const card = document.createElement('section');
    card.className = 'place';
    card.style.backgroundImage = `url(${urlOf(`bg-${w.id}`)})`;
    card.innerHTML = `<h3>${w.name}</h3><div class="set"></div>`;
    for (const l of LEVELS.filter((q) => q.id >= w.from && q.id <= w.to)) {
      const b = document.createElement('button');
      const n = save.stars[l.id] || 0;
      const shut = !UNLOCK_ALL && l.id > save.open;
      b.className = `lv${n ? ' done' : l.id === save.open ? ' next' : ''}`;
      b.disabled = shut;
      b.setAttribute('aria-label', `Level ${l.id}, ${l.name}${shut ? ', locked' : `, ${n} stars`}`);
      b.innerHTML = shut ? LOCK : `${l.id}<span>${starRow(n)}</span>`;
      b.onclick = () => { wake(); sfx.tap(); load(l.id); };
      card.lastElementChild.append(b);
    }
    return card;
  }));
  show('levels');
}

// The title: Flick lights up, the vault blows, coins fly, and round again.
const scene = $('scene');
for (let k = 0; k < 14; k++) {
  const c = document.createElement('img');
  c.className = 'c';
  c.src = urlOf(k % 3 ? 'coin1' : 'coin2');
  c.alt = '';
  c.style.cssText = `--x:${(k % 2 ? 1 : -1) * (8 + ((k * 37) % 48))}vw;--y:-${12 + ((k * 23) % 26)}vh;--w:${(k % 5) * 0.05}s`;
  scene.append(c);
}
const ACTS = [['idle', 1700], ['lit', 1500], ['boom', 1500], ['calm', 1700]];
function playScene(k = 0) {
  if (!$('title').classList.contains('on')) { setTimeout(playScene, 600); return; }
  scene.dataset.s = ACTS[k][0];
  setTimeout(() => playScene((k + 1) % ACTS.length), ACTS[k][1]);
}

function title() { mode = 'title'; paused = false; room('bank'); show('title'); checkBuild(); }

// --- hints ---------------------------------------------------------------------------
// The first is a nudge in words, and free. After that each video shows one more
// piece of a setup that works. Bought hints stay bought.

const shown = () => Math.min(save.hints[level.id] || 0, level.solution.length);

/** The bought pieces that are not in their place yet. */
function hintList() {
  if (mode !== 'setup') return [];
  const put = [...game.pieces];
  return level.solution.slice(0, shown()).map(([kind, x, y], k) => ({ kind, x, y, n: level.solution.length > 1 ? k + 1 : 0 }))
    .filter((h) => {
      const i = put.findIndex((p) => p.kind === h.kind && Math.abs(p.x - h.x) <= 6 && Math.abs(p.y - h.y) <= 6);
      if (i >= 0) put.splice(i, 1);
      return i < 0;
    });
}

function askHint() {
  if (mode === 'run' || mode === 'won') return;
  if (mode === 'lost') again();
  paused = true;
  const left = level.solution.length - shown();
  $('showpiece').hidden = !left;
  $('showleft').textContent = left === 1 ? 'the last one' : `${left} to find`;
  $('hintdone').hidden = !!left;
  show('hint');
}

const acts = {
  nudge() { paused = false; show(null); tip(level.hint); },
  async piece() {
    if (!await rewarded()) return;
    save.hints[level.id] = shown() + 1;
    keep();
    paused = false;
    show(null);
    sfx.star(1);
    tip(level.solution.length > 1 ? 'Let it go inside the gold line. Mind the order.' : 'Let it go inside the gold line.');
  },
  play() { goFull(); load(save.open); },
  levels: levelList,
  title,
  resume() { paused = false; show(null); },
  /** Everything back in the tray. Retry leaves the pieces where they are. */
  reset() { input.drop(); game.pieces = []; paused = false; again(); },
  retry() { paused = false; again(); },
  hint: askHint,
  mute() { save.muted = !save.muted; setMuted(save.muted); keep(); $('mute').textContent = `Sound: ${save.muted ? 'off' : 'on'}`; },
  replay: again,
  next() { if (level.id === LEVELS.length) levelList(); else load(level.id + 1); },
  skip() { save.open = Math.max(save.open, Math.min(LEVELS.length, level.id + 1)); keep(); acts.next(); },
  update(b) { b.disabled = true; hardRefresh((m) => { b.textContent = m; }); },
};
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  wake();
  if (b.dataset.act !== 'update') sfx.tap();
  acts[b.dataset.act](b);
});
$('go').onclick = () => { if (mode === 'setup') light(); else if (mode !== 'won') again(); };
$('tray').addEventListener('click', (ev) => {
  const slot = ev.target.closest('.slot.placed');
  if (!slot || !game.canEdit() || input.ghost) return;
  const k = game.pieces.map((p) => p.kind).lastIndexOf(slot.dataset.kind);
  if (k < 0) return;
  game.pieces.splice(k, 1);
  sfx.pick();
  game.changed();
});
$('ask').onclick = () => { sfx.tap(); askHint(); };
$('back').onclick = () => { sfx.tap(); levelList(); };
$('menu').onclick = () => {
  sfx.tap();
  if (mode === 'won') return;
  paused = true;
  $('mute').textContent = `Sound: ${save.muted ? 'off' : 'on'}`;
  $('pause').querySelector('[data-act=retry]').disabled = mode === 'setup';
  $('pause').querySelector('[data-act=reset]').disabled = $('reset').disabled;
  show('pause');
  checkBuild();
};

// Phones only: hide the browser's own bars while playing.
function goFull() {
  if (!matchMedia('(pointer:coarse)').matches || document.fullscreenElement) return;
  const e = document.documentElement;
  const f = e.requestFullscreen || e.webkitRequestFullscreen;
  if (f) Promise.resolve(f.call(e, { navigationUI: 'hide' })).catch(() => {});
}

// --- which build is this --------------------------------------------------------------

async function checkBuild() {
  const rows = [...document.querySelectorAll('.build')];
  const say = (t, stale, label) => rows.forEach((r) => {
    r.firstElementChild.textContent = t;
    r.classList.toggle('stale', !!stale);
    if (!r.lastElementChild.disabled) r.lastElementChild.textContent = label || 'Force refresh';
  });
  say(`Build ${BUILD}, ${BUILT}. Checking…`);
  const n = await latestBuild();
  if (n === null) say(`Build ${BUILD}, ${BUILT}. Could not check for a newer one.`);
  else if (n > BUILD) say(`Build ${BUILD}. Build ${n} is ready.`, true, `Update to build ${n}`);
  else say(`Build ${BUILD}, ${BUILT}. Up to date.`);
}

// --- the clock -------------------------------------------------------------------------

function hear(e) {
  switch (e.t) {
    case 'boom':
      view.boom(e);
      sfx.boom(e.n, slow.rate < 0.6);
      if (sim.booms > 1) view.count(`x${sim.booms}`, e.x, Math.max(16, e.y - 12), '#ffe08a', Math.min(1.5, 0.8 + sim.booms * 0.06));
      break;
    case 'near':
      if (time > slow.next) {
        slow.next = time + 3; slow.until = time + 1.15; slow.want = 0.13; slow.zoom = 1.55; slow.hold = true;
        view.cam.tx = e.x; view.cam.ty = e.y;
        sfx.hold();
      }
      break;
    case 'open':
      view.opened(e, sim.vaults[e.id]);
      slow.until = time + 0.75; slow.want = 0.3; slow.hold = false; slow.next = time + 1.2;
      sfx.open();
      break;
    case 'chip': view.chips(e.i); break;
    case 'smash': view.smash(e); sfx.smash(); break;
    case 'thud': view.thud(e); sfx.thud(); break;
    case 'press': view.press(e); sfx.press(); break;
    case 'fizz': view.fizz(e.i); sfx.fizz(); break;
    case 'catch': if (e.m !== POWDER) sfx.catches(); break;
    case 'hiss': case 'melt': sfx.hiss(); break;
    case 'match': sfx.match(); break;
    default:
  }
}

let last = performance.now();
let owed = 0;
let held = false;                 // tests drive the clock themselves
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (held) return;
  if (mode === 'run' || input.ghost) view.pace(dt);
  advance(dt);
}

function advance(dt) {
  if (mode === 'title') return;
  time += dt;

  if (time > slow.until && slow.want < 1) {
    // The door had its moment. If it is still shut, it says so.
    if (slow.hold && mode === 'run' && sim.hurt > 0 && sim.vaults.some((v) => !v.open && v.hit)) sfx.clank();
    slow.want = 1; slow.zoom = 1; slow.hold = false;
  }
  slow.rate += (slow.want - slow.rate) * (1 - Math.exp(-dt * (slow.want < slow.rate ? 22 : 5)));
  view.cam.zoom += (slow.zoom - view.cam.zoom) * (1 - Math.exp(-dt * 7));
  if (view.cam.tx !== undefined) {
    const k = view.cam.zoom < 1.02 ? 1 : 1 - Math.exp(-dt * 8);
    view.cam.x += (view.cam.tx - view.cam.x) * k; view.cam.y += (view.cam.ty - view.cam.y) * k;
  }

  if (!paused && mode !== 'setup' && mode !== 'lost') {
    owed += dt * 60 * slow.rate;
    for (let n = 0; owed >= 1 && n < 6; n++) {
      owed--;
      step(sim);
      const evs = sim.events;
      sim.events = [];
      for (const e of evs) hear(e);
      if (mode === 'run' && sim.state === 'won') win();
      else if (mode === 'run' && sim.state === 'lost') { lose(); break; }
    }
    if (owed > 6) owed = 0;
  }
  if (mode === 'setup' && pouring) pour();

  const g = input.ghost;
  const calmNow = mode === 'setup' && !pouring;
  view.render(sim, {
    mode, ghost: g, time, dt,
    hints: calmNow ? hintList() : [],
    tapMe: calmNow && !g && game.pieces.length > 0,
    died: mode === 'lost' && !sim.hurt ? sim.lastHot : -1,
  });
}

/** The board fills the width where it can; the rock runs on to the screen's edges. */
function fit() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = $('say').getBoundingClientRect().bottom + 2;
  const low = $('bottom').getBoundingClientRect().top - 4;
  const s = Math.min(vw / W, (low - top) / H, 5.4);
  view.resize((vw - W * s) / 2, top + (low - top - H * s) / 2, s, vw, vh);
}
window.addEventListener('resize', fit);
document.addEventListener('visibilitychange', () => { last = performance.now(); });

title();
playScene();
loadAll((n, all) => { $('load').firstElementChild.style.width = `${(100 * n) / all}%`; }).then(() => {
  if (!view.setup()) throw new Error('This browser cannot draw the game (no WebGL 2).');
  document.body.classList.add('ready');
  fit();
  requestAnimationFrame(frame);
}).catch((e) => {
  $('load').className = 'bad';
  $('load').textContent = `${e.message} Try Force refresh below.`;
});

// For testing from the console.
window.bv = {
  load, light, again, game, save, LEVELS,
  get sim() { return sim; }, get mode() { return mode; }, get slow() { return slow; },
  solve(id) { load(id); game.pieces = level.solution.map(([kind, x, y]) => ({ kind, x, y })); game.changed(); },
  W,
  /** Stop the clock and move it on by hand, one 60th of a second at a time. */
  frames(n) { held = true; for (let k = 0; k < n; k++) advance(1 / 60); return [mode, sim.tick, sim.booms, sim.vaults.map((v) => v.hp)]; },
  release() { held = false; },
};
