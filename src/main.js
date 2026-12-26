// The game itself: screens, the setup / run / result flow, and the clock.

import { LEVELS } from './levels.js';
import { createSim, step, fork, addPiece, pourStep, failReason, dropLive, tapGadget, fling, W, H } from './sim.js';
import { PIECES, POWDER } from './materials.js';
import { loadAll, urlOf } from './assets.js';
import { PARTS, SLOTS } from './wardrobe.js';
import { wear, DYES } from './looks.js';
import * as view from './view.js';
import { setupInput } from './input.js';
import { sfx, wake, rest as hushAll, burn, setMuted, setTune, soundState } from './audio.js';
import { rewarded } from './ads.js';
import { BUILD, BUILT, latestBuild, hardRefresh } from './update.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'boomvault.save.2';
const FIRST_THROW = LEVELS.find((l) => l.sparks).id;
const UNLOCK_ALL = true;    // for testing: every level is open. Set to false before release.

// --- saved progress ------------------------------------------------------------

// tries: lit per level, to see where testers get stuck. hints: pieces shown.
const save = { stars: {}, open: 1, muted: false, music: true, tries: {}, hints: {}, look: { name: '', dye: 'red', on: {} } };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE) || '{}')); } catch { /* start fresh */ }
// Levels are saved under their key. `open` counts places in the order, which
// changed when Flick's levels were mixed in: go on at the first one not won.
if (!save.mixed) { save.open = LEVELS.find((l) => !save.stars[l.key])?.id ?? LEVELS.length; save.mixed = 1; }
save.look.on ||= {};
/** What the player calls him. */
const called = () => save.look.name || 'Flick';
function keep() { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* private mode */ } }
setMuted(save.muted);
setTune(save.music);

// --- state -----------------------------------------------------------------------

let mode = 'title';         // title | setup | run | lost | won
let level = LEVELS[0];
let sim = createSim(level);
let paused = false;
let fails = 0;
let time = 0;
// Slow motion and the camera, both in real seconds.
const slow = { rate: 1, want: 1, until: 0, next: 0, zoom: 1 };

// What was done since Flick was lit: pieces dropped, and how many moves in all.
let live = [];
let moves = 0;
// Bought hints with a moment to them: how far the player is from the saved run.
let shift = 0;
let done = new Set();

const game = {
  get level() { return level; },
  pieces: [],
  get sim() { return sim; },
  canEdit: () => mode === 'setup' && !paused,
  canDrop: () => mode === 'run' && !paused,
  canThrow: () => (level.sparks || 0) > 0 && !paused && (mode === 'setup' || (mode === 'run' && sim.sparks > 0)),
  redraw: () => drawTray(),
  /** A piece let go while it burns. It is gone from the tray until the next try. */
  dropLive(p) {
    if (!dropLive(sim, p, game.pieces.length + live.length + 1)) return false;
    did('drop', (m) => m[2] === p.kind);
    live.push(p);
    sfx.drop(p.kind);
    if (PIECES[p.kind].r) view.pop(p);
    view.pouring(game.pieces.length + live.length, p.kind);
    return true;
  },
  tapGadget(k) {
    if (mode === 'setup') { sfx.no(); view.wiggle(k, time); tip('Light me first! Then tap that.'); return; }
    if (!tapGadget(sim, k)) { sfx.no(); view.wiggle(k, time); return; }
    did('tap', (m) => m[2] === k);
  },
  throwSpark(vx, vy) {
    if (mode === 'setup') light();
    if (!fling(sim, vx, vy)) return;
    did('throw', () => true);
    view.threw(sim.embers.at(-1), time);
    drawTray();
  },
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
    view.pouring(game.pieces.length, game.pieces.at(-1).kind);
    drawTray();
  },
  refused(onBoard) { if (onBoard) sfx.no(); else sfx.tap(); },
  tapMatch() { light(); },
  tapBoard() { if (mode === 'lost') again(); },
};
const input = setupInput(game);

/** Counts a move, and ticks off the bought hint it matches. */
function did(what, same) {
  moves++;
  const k = (level.moves || []).findIndex((m, n) => !done.has(n) && m[1] === what && same(m));
  if (k < 0) return;
  done.add(k);
  shift = sim.tick - level.moves[k][0];
}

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
  if (!level.tray.length) {
    const p = document.createElement('p');
    p.textContent = level.sparks ? 'Pull back anywhere, then let go to throw.' : `Light ${called()}, then tap whatever glows.`;
    $('tray').replaceChildren(p);
    return;
  }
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
  out.push(...live.map((p) => p.kind));
  if (input.ghost) out.push(input.ghost.kind);
  tray.className = `${['none', 'few', 'few', 'few', 'four'][level.tray.length] || 'many'}${mode === 'setup' ? '' : mode === 'run' ? ' live' : ' locked'}`;
  for (const slot of tray.querySelectorAll('.slot')) {
    const at = out.indexOf(slot.dataset.kind);
    slot.classList.toggle('used', at >= 0);
    slot.classList.toggle('placed', mode === 'setup' && at >= 0 && at < placed);
    if (at >= 0) out[at] = null;
  }
  const go = $('go');
  go.className = mode === 'setup' ? '' : 'again';
  go.textContent = mode === 'setup' ? 'Light' : mode === 'run' ? 'Stop' : 'Retry';
  if (mode === 'lost' || (mode === 'setup' && game.pieces.length === level.tray.length && !level.sparks)) go.classList.add('pulse');
  document.body.classList.toggle('lost', mode === 'lost');
  showHow();
  $('reset').disabled = mode === 'setup' && !placed;
  $('ask').disabled = mode === 'run' || mode === 'won';
}

/** The very first piece: a hand shows how to drag it. */
function showHow() {
  const slot = $('tray').querySelector('.slot');
  const on = mode === 'setup' && level.id === 1 && !game.pieces.length && !input.ghost && !!slot;
  if (on) {
    const b = slot.getBoundingClientRect();
    $('glove').style.left = `${b.left + b.width / 2 - 14}px`;
    $('glove').style.top = `${b.top + b.height * 0.42}px`;
  }
  $('glove').classList.toggle('on', on);
}

/** What Flick says. look: the face he pulls, 'bad', 'idea' or 'blow'. */
function tip(text, look = '') {
  text = text.replace('{name}', called());
  const say = $('say');
  if ($('tip').textContent !== text) { say.classList.remove('hop'); void say.offsetWidth; say.classList.add('hop'); }
  $('tip').textContent = text;
  for (const c of ['bad', 'idea', 'blow']) say.classList.toggle(c, c === look);
}

// --- flow -------------------------------------------------------------------------

function show(id) {
  document.body.classList.toggle('front', id === 'title' || id === 'levels' || id === 'looks');
  for (const s of ['title', 'levels', 'looks', 'pause', 'win', 'hint']) $(s).classList.toggle('on', s === id);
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
  fresh();
  view.forget();
  fails = 0;
  mode = 'setup';
  paused = false;
  calm();
  rebuild();
  show(null);
  $('name').innerHTML = `<b>${level.id}</b>${level.name}`;
  room(view.worldOf(level.id).id);
  tip(level.tip, mood());
  for (const id of ['ask', 'after-hint']) $(id).classList.remove('pulse');
  buildTray();
  drawTray();
  fit();
  showHow();
}

const mood = () => (sim.gads.some((g) => g.type === 'bellows') ? 'blow' : '');

/** Nothing done yet in this run. */
function fresh() { live = []; moves = 0; shift = 0; done = new Set(); }

function light() {
  if (mode !== 'setup' || paused) return;
  wake();
  input.drop();
  fresh();
  rebuild();
  mode = 'run';
  save.tries[level.key] = (save.tries[level.key] || 0) + 1;
  keep();
  sfx.start();
  sfx.tap();
  // Said a few times, then the gold rim on the tray has to do.
  if (!level.moves && game.pieces.length < level.tray.length && (save.told || 0) < 3) {
    save.told = (save.told || 0) + 1;
    keep();
    tip("Burning! You can still drop things in. Time slows while you hold them.");
  }
  drawTray();
}

function again() {
  calm();
  input.drop();
  fresh();
  mode = 'setup';
  rebuild();
  show(null);
  tip(level.tip, mood());
  drawTray();
}

function lose() {
  mode = 'lost';
  input.drop();
  fails++;
  for (const id of ['ask', 'after-hint']) $(id).classList.toggle('pulse', fails >= 2);
  // Stuck players may move on.
  $('after-skip').hidden = fails < 4 || level.id === LEVELS.length;
  sfx.lost();
  tip(failReason(sim), 'bad');
  drawTray();
}

function win() {
  mode = 'won';
  input.drop();
  drawTray();
  // Pieces count, and in the live levels so does every tap and throw.
  const used = game.pieces.length + (level.moves ? moves : live.length);
  const stars = used <= level.par ? 3 : used <= level.par + (level.moves ? 2 : 1) ? 2 : 1;
  const word = level.moves ? 'move' : 'piece';
  save.stars[level.key] = Math.max(save.stars[level.key] || 0, stars);
  save.open = Math.max(save.open, Math.min(LEVELS.length, level.id + 1));
  keep();
  const mine = sim;
  const later = (ms, fn) => setTimeout(() => { if (sim === mine && mode === 'won') fn(); }, ms);
  later(2900, () => {
    sfx.won();
    for (const s of $('stars').children) s.className = '';
    $('wininfo').textContent = `${used} ${word}${used === 1 ? '' : 's'}`
      + (stars < 3 ? `. Three stars with ${level.par}.` : !level.moves && level.par < level.tray.length ? '. Nobody needs the rest.' : '.');
    $('win').querySelector('[data-act=next]').textContent = level.id === LEVELS.length ? 'Levels' : 'Next';
    show('win');
    for (let k = 0; k < stars; k++) later(280 + k * 260, () => { $('stars').children[k].className = 'on'; sfx.star(k); });
  });
}

const LOCK = `<img class="lock" src="${urlOf('ui-lock')}" alt="">`;
const starRow = (n) => [1, 2, 3].map((k) => `<img src="${urlOf('star')}" alt="" class="${k > n ? 'off' : ''}">`).join('');

function levelList() {
  mode = 'title';
  $('total').textContent = `${LEVELS.reduce((a, l) => a + (save.stars[l.key] || 0), 0)}/${LEVELS.length * 3}`;
  $('places').replaceChildren(...view.WORLDS.map((w) => {
    const card = document.createElement('section');
    card.className = 'place';
    card.style.backgroundImage = `url(${urlOf(`bg-${w.id}`)})`;
    card.innerHTML = `<h3>${w.name}</h3><div class="set"></div>`;
    for (const l of LEVELS.filter((q) => q.id >= w.from && q.id <= w.to)) {
      const b = document.createElement('button');
      const n = save.stars[l.key] || 0;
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

// --- his name and looks ----------------------------------------------------------------

const TABS = [...SLOTS.filter((t) => PARTS.some((p) => p.slot === t.id)), { id: 'dye', name: 'Colour' }];
let tab = TABS[0].id;

function showName() {
  document.querySelector('#who span').textContent = called();
  $('who').classList.toggle('long', called().length > 8);
}

const NOTHING = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></svg>';

/** What there is to choose from in the open tab. */
function showPicks() {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.tab === tab);
  const dye = tab === 'dye';
  $('picks').className = dye ? 'dyes' : '';
  const all = dye ? DYES : [{ id: '', name: 'Nothing' }, ...PARTS.filter((p) => p.slot === tab)];
  $('picks').replaceChildren(...all.map((p) => {
    const b = document.createElement('button');
    b.className = dye ? 'dye' : 'pick';
    b.dataset.pick = p.id;
    b.setAttribute('aria-label', p.name);
    if (dye) b.style.setProperty('--c', p.show);
    else b.innerHTML = p.id ? `<img src="${urlOf(`w-${p.id}`)}" alt="">` : NOTHING;
    b.onclick = () => {
      wake(); sfx.pick();
      if (dye) change({ dye: p.id }, 'lit'); else change({ on: { ...save.look.on, [p.slot || tab]: p.id } }, 'win');
    };
    return b;
  }));
  markPicks();
  reveal();
}

/** Scrolls to what he has on. The last row fades while there is more below it. */
function reveal() {
  const box = $('picks');
  const on = box.querySelector('[aria-pressed=true]');
  box.scrollTop = on ? on.offsetTop - box.firstChild.offsetTop - (box.clientHeight - on.offsetHeight) / 2 : 0;
  fade();
}
function fade() {
  const box = $('picks');
  box.classList.toggle('more', box.scrollTop + box.clientHeight < box.scrollHeight - 6);
}

function markPicks() {
  const now = tab === 'dye' ? save.look.dye : save.look.on[tab] || '';
  for (const b of $('picks').children) b.setAttribute('aria-pressed', b.dataset.pick === now);
}

/** In front of the mirror: the next pose, or the one asked for. */
function pose(name) {
  const all = [...$('mirror').children];
  const at = all.findIndex((i) => i.classList.contains('on'));
  const to = name ? all.find((i) => i.dataset.pose === name) : all[(at + 1) % all.length];
  for (const i of all) i.classList.remove('on');
  void to.offsetWidth;                           // the same pose hops again
  to.classList.add('on');
}

async function change(look, then) {
  Object.assign(save.look, look);
  keep();
  markPicks();
  if (await wear(save.look)) pose(then);
}

/** Anything goes. */
function surprise() {
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const on = {};
  for (const t of SLOTS) if (Math.random() < 0.7) on[t.id] = any(PARTS.filter((p) => p.slot === t.id))?.id || '';
  change({ on, dye: any(DYES).id }, 'win');
  reveal();
}

$('tabs').hidden = TABS.length < 2;
$('picks').onscroll = fade;
$('tabs').replaceChildren(...TABS.map((t) => {
  const b = document.createElement('button');
  b.dataset.tab = t.id;
  b.textContent = t.name;
  b.onclick = () => { wake(); sfx.tap(); tab = t.id; showPicks(); };
  return b;
}));
$('called').value = save.look.name;
$('called').addEventListener('input', () => {
  save.look.name = $('called').value.replace(/\s+/g, ' ').trim().slice(0, 12);
  keep();
  showName();
});
$('called').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') $('called').blur(); });
// The keyboard pushes the page up on iPhones and does not always put it back.
$('called').addEventListener('blur', () => { $('called').value = save.look.name; window.scrollTo(0, 0); });
showName();

// --- hints ---------------------------------------------------------------------------
// The first is a nudge in words, and free. After that each video shows one more
// piece of a setup that works. Bought hints stay bought.

const steps = () => [...level.solution.map(([kind, x, y]) => ({ kind, x, y })), ...(level.moves || []).map((m, k) => ({ move: m, k }))];
const shown = () => Math.min(save.hints[level.key] || 0, steps().length);

/** The bought steps that are not done yet. Things to do live say when. */
function hintList() {
  if (mode !== 'setup' && mode !== 'run') return [];
  const put = [...game.pieces];
  const all = steps();
  return all.slice(0, shown()).map((h, k) => ({ ...h, n: all.length > 1 ? k + 1 : 0 }))
    .filter((h) => {
      if (h.move) return !done.has(h.k);
      if (mode === 'run') return false;
      const i = put.findIndex((p) => p.kind === h.kind && Math.abs(p.x - h.x) <= 6 && Math.abs(p.y - h.y) <= 6);
      if (i >= 0) put.splice(i, 1);
      return i < 0;
    })
    .map((h) => (h.move ? { ...h, wait: h.move[0] + shift - (mode === 'run' ? sim.tick : 0), run: mode === 'run' } : h));
}

function askHint() {
  if (mode === 'run' || mode === 'won') return;
  if (mode === 'lost') again();
  paused = true;
  const left = steps().length - shown();
  $('showpiece').hidden = !left;
  $('showleft').textContent = left === 1 ? 'the last one' : `${left} to find`;
  $('hintdone').hidden = !!left;
  show('hint');
}

/** Both sound buttons say how it is, and what a tap does. */
function showSound() {
  $('music').textContent = save.music ? 'Music is on' : 'Music is off. Turn it on';
  $('music').disabled = save.muted;
  $('mute').textContent = save.muted ? 'Sound is off. Turn it on' : 'Sound is on';
  $('speaker').classList.toggle('off', save.muted);
  $('speaker').setAttribute('aria-label', save.muted ? 'Sound is off. Turn it on' : 'Sound is on. Turn it off');
}

const acts = {
  nudge() { paused = false; show(null); tip(level.hint, 'idea'); },
  async piece() {
    if (!await rewarded()) return;
    save.hints[level.key] = shown() + 1;
    keep();
    paused = false;
    show(null);
    sfx.star(1);
    tip(steps()[shown() - 1].move ? 'Light me, then do it when the gold ring closes.' : steps().length > 1 ? 'Let it go inside the gold line. Mind the order.' : 'Let it go inside the gold line.', 'idea');
  },
  play() { goFull(); load(save.open); },
  levels: levelList,
  title,
  looks() { mode = 'title'; show('looks'); showPicks(); pose('idle'); },
  pose: () => pose(),
  surprise,
  resume() { paused = false; show(null); },
  /** Everything back in the tray. Retry leaves the pieces where they are. */
  reset() { input.drop(); game.pieces = []; paused = false; again(); },
  retry() { paused = false; again(); },
  hint: askHint,
  mute() { save.muted = !save.muted; setMuted(save.muted); keep(); showSound(); if (!save.muted) sfx.star(1); },
  music() { save.music = !save.music; setTune(save.music); keep(); showSound(); },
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
  $('pause').querySelector('[data-act=retry]').disabled = mode === 'setup';
  $('pause').querySelector('[data-act=reset]').disabled = $('reset').disabled;
  show('pause');
  // For testing: what the phone says about the sound. A moment later, so its clock has moved.
  if (UNLOCK_ALL) setTimeout(() => { $('heard').textContent = `Sound check: ${soundState()}`; }, 400);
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
      sfx.boom(e.n);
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
    case 'chip': view.chips(e.i); sfx.chip(); break;
    case 'smash': view.smash(e); sfx.smash(); break;
    case 'thud': view.thud(e); sfx.thud(); break;
    case 'press': view.press(e); sfx.press(); break;
    case 'fizz': view.fizz(e.i); sfx.fizz(); break;
    case 'catch': if (e.m !== POWDER) sfx.catches(); break;
    case 'hiss': view.hiss(e.i, time); sfx.hiss(); break;
    case 'melt': sfx.drip(); break;
    case 'match': sfx.match(); break;
    case 'valve': sfx.valve(e.on); break;
    case 'bellows': sfx.puff(); view.puff(sim.gads[e.k]); break;
    case 'tilt': sfx.clack(); view.thud({ x: e.x, y: e.y, soft: true }); break;
    case 'dry': sfx.dry(); break;
    case 'fling': sfx.fling(); break;
    case 'bounce': sfx.bounce(); view.scrape(e); break;
    case 'land': sfx.land(); view.scrape(e); break;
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
  if (mode === 'title') { burn(0); return; }
  time += dt;

  if (time > slow.until && slow.want < 1) {
    // The door had its moment. If it is still shut, it says so.
    if (slow.hold && mode === 'run' && sim.hurt > 0 && sim.vaults.some((v) => !v.open && v.hit)) sfx.clank();
    slow.want = 1; slow.zoom = 1; slow.hold = false;
  }
  // Holding a piece or a throw slows the world, so there is time to think. So
  // does a spark flying past the mouth of a bellows.
  let want = slow.want;
  if (mode === 'run' && (input.ghost || input.aim)) want = Math.min(want, 0.22);
  else if (mode === 'run' && sim.embers.length && view.inWind(sim)) want = Math.min(want, 0.4);
  slow.rate += (want - slow.rate) * (1 - Math.exp(-dt * (want < slow.rate ? 22 : 7)));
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
    mode, ghost: g, time, dt, flow: paused ? 0 : dt * slow.rate,
    hints: calmNow || mode === 'run' ? hintList() : [],
    aim: input.aim,
    // Until the first win: how to pull back and let go.
    pullMe: calmNow && level.id === FIRST_THROW && !save.stars[level.key] && !input.aim && !hintList().length,
    hand: level.id <= 3,
    slowed: mode === 'run' && !paused && !!(input.ghost || input.aim),
    tapMe: calmNow && !g && !input.aim && !level.sparks && (game.pieces.length > 0 || !level.tray.length),
    died: mode === 'lost' && !sim.hurt ? sim.lastHot : -1,
  });
  burn(!paused && (mode === 'run' || mode === 'won') ? view.burning() : 0, slow.rate);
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
document.addEventListener('visibilitychange', () => { last = performance.now(); hushAll(document.hidden); });
window.addEventListener('pageshow', () => hushAll(false));
// Any touch at all brings the sound back, wherever it lands.
for (const t of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, wake, { capture: true, passive: true });
showSound();

title();
playScene();
loadAll((n, all) => { $('load').firstElementChild.style.width = `${(100 * n) / all}%`; }).then(() => {
  return wear(save.look);
}).then(() => {
  if (!view.setup()) throw new Error('This browser cannot draw the game (no WebGL 2).');
  document.body.classList.add('ready');
  fit();
  requestAnimationFrame(frame);
}).catch((e) => {
  $('load').className = 'bad';
  $('load').textContent = `${e.message} Try Force refresh below.`;
});

// For testing from the console.
let script = [];
function act() {
  while (mode === 'run' && script.length && script[0][0] <= sim.tick) {
    const [, what, a, b, c] = script.shift();
    if (what === 'drop') { game.dropLive({ kind: a, x: b, y: c }); drawTray(); } else if (what === 'tap') game.tapGadget(a); else game.throwSpark(a, b);
  }
}
const bv = window.bv = {
  load, light, again, game, save, LEVELS, input, win: () => moves,
  get sim() { return sim; }, get mode() { return mode; }, get slow() { return slow; },
  /** Plays the saved answer, live moves and all. */
  replay(id) { bv.solve(id); light(); script = (level.moves || []).map((m) => [...m]); },
  solve(id) { load(id); game.pieces = level.solution.map(([kind, x, y]) => ({ kind, x, y })); game.changed(); },
  W,
  /** Stop the clock and move it on by hand, one 60th of a second at a time. */
  frames(n) { held = true; for (let k = 0; k < n; k++) { act(); advance(1 / 60); } return [mode, sim.tick, sim.booms, sim.vaults.map((v) => v.hp)]; },
  release() { held = false; },
};
