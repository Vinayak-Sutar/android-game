// Plays every level without drawing it, across a few CPU threads.
//   node tools/check-levels.mjs [tries per level] [only this level]
//
// Must hold: doing nothing loses, the saved solution wins, and it wins the
// same way twice. Random setups then show how forgiving each level is.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { LEVELS } from '../src/levels.js';
import { createSim, step, hash, addPiece, settle, doMove, W, H, SNAP } from '../src/sim.js';

/** Plays a setup, and anything done while it burns. Unused sparks do not keep it going. */
function play(level, pieces, moves = []) {
  const s = createSim(level, pieces);
  const todo = [...moves].sort((a, b) => a[0] - b[0]);
  s.refused = 0;
  while (s.state === 'run') {
    while (todo.length && todo[0][0] <= s.tick) if (!doMove(s, todo.shift(), 90 + todo.length)) s.refused++;
    if (!todo.length && s.sparks && s.tick > 60) s.sparks = 0;
    step(s);
    s.events.length = 0;
  }
  return s;
}

/** Somebody mashing the screen: taps, throws and drops at random moments. */
function randomMoves(level, rnd, spare) {
  const out = [];
  const when = () => 45 + Math.floor(rnd() * 400);
  createSim(level).gads.forEach((g, k) => { for (let n = Math.floor(rnd() * 3); n > 0; n--) out.push([when(), 'tap', k]); });
  for (let n = level.sparks || 0; n > 0; n--) out.push([when(), 'throw', Math.floor(rnd() * 600), Math.floor(rnd() * 700) - 600]);
  for (const kind of spare) if (rnd() < 0.7) out.push([when(), 'drop', kind, Math.floor((rnd() * W) / SNAP) * SNAP, Math.floor((rnd() * H) / SNAP) * SNAP]);
  return out;
}

function randomSetup(level, rnd) {
  const tray = [...level.tray];
  if (!tray.length) return [];
  const want = 1 + Math.floor(rnd() * tray.length);
  const world = createSim(level);
  const out = [];
  while (out.length < want) {
    const [kind] = tray.splice(Math.floor(rnd() * tray.length), 1);
    for (let t = 0; t < 200; t++) {
      const x = Math.floor((rnd() * W) / SNAP) * SNAP;
      const y = Math.floor((rnd() * H) / SNAP) * SNAP;
      if (!addPiece(world, { kind, x, y }, out.length + 1)) continue;
      settle(world);
      out.push({ kind, x, y });
      break;
    }
  }
  return out;
}

if (!isMainThread) {
  const { id, tries, seed } = workerData;
  const level = LEVELS.find((l) => l.id === id);
  let r = seed;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const wins = [];
  for (let k = 0; k < tries; k++) {
    let p = randomSetup(level, rnd);
    let m = [];
    if (level.moves) {
      if (rnd() < 0.7) p = [];
      const spare = [...level.tray];
      for (const q of p) spare.splice(spare.indexOf(q.kind), 1);
      m = randomMoves(level, rnd, spare);
    }
    if (play(level, p, m).state === 'won') wins.push(p);
  }
  // The right idea, placed carelessly: every piece up to two steps off.
  let near = 0;
  const loose = Math.ceil(tries / 4);
  for (let k = 0; k < loose; k++) {
    const off = () => (Math.floor(rnd() * 5) - 2) * SNAP;
    const set = level.solution.map(([kind, x, y]) => ({ kind, x: x + off(), y: y + off() }));
    // Live moves: up to a quarter second early or late, and throws up to 5% off.
    const late = () => Math.floor(rnd() * 31) - 15;
    const wide = (v) => Math.round(v * (0.95 + rnd() * 0.1));
    const moves = (level.moves || []).map(([t, what, a, b, c]) => (what === 'drop' ? [t + late(), what, a, b + off(), c + off()]
      : what === 'throw' ? [t, what, wide(a), wide(b)] : [t + late(), what, a]));
    if (play(level, set, moves).state === 'won') near++;
  }
  parentPort.postMessage({ id, tries, wins, near, loose });
} else {
  const tries = Number(process.argv[2] ?? 240);
  const only = Number(process.argv[3] ?? 0);
  const levels = LEVELS.filter((l) => !only || l.id === only);
  let bad = 0;
  const base = levels.map((level) => {
    const sol = level.solution.map(([kind, x, y]) => ({ kind, x, y }));
    const a = play(level, sol, level.moves);
    const b = play(level, sol, level.moves);
    const none = play(level, []);
    const world = createSim(level);
    const fits = sol.every((p, k) => {
      const ok = addPiece(world, p, k + 1);
      settle(world);
      return ok && p.x % SNAP === 0 && p.y % SNAP === 0;
    });
    const tray = [...level.tray];
    const drops = (level.moves || []).filter((m) => m[1] === 'drop').map((m) => ({ kind: m[2] }));
    const owned = [...sol, ...drops].every((p) => { const i = tray.indexOf(p.kind); if (i < 0) return false; tray.splice(i, 1); return true; });
    const faults = [
      a.state !== 'won' && 'SOLUTION FAILS', none.state === 'won' && 'WINS WITH NOTHING',
      hash(a) !== hash(b) && 'NOT REPEATABLE', !fits && 'SOLUTION DOES NOT FIT', !owned && 'PIECE NOT IN TRAY',
      sol.length + drops.length > level.par && 'SOLUTION OVER PAR', a.refused && 'A MOVE WAS REFUSED',
    ].filter(Boolean);
    bad += faults.length;
    return { level, secs: a.tick / 60, booms: a.booms, spare: a.vaults.map((v) => v.hp), faults };
  });

  const threads = Math.max(2, Math.min(10, availableParallelism() - 4));
  const jobs = [];
  const parts = Math.max(1, Math.ceil((threads * 2) / levels.length));
  for (const l of levels) for (let k = 0; k < parts; k++) jobs.push({ id: l.id, tries: Math.ceil(tries / parts), seed: 1 + l.id * 1000 + k * 77 });
  const got = new Map(levels.map((l) => [l.id, { n: 0, wins: [], near: 0, loose: 0 }]));
  const run = () => new Promise((done, fail) => {
    const next = () => {
      const job = tries && jobs.shift();
      if (!job) { done(); return; }
      const w = new Worker(new URL(import.meta.url), { workerData: job });
      w.on('message', (m) => { const g = got.get(m.id); g.n += m.tries; g.wins.push(...m.wins); g.near += m.near; g.loose += m.loose; });
      w.on('error', fail);
      w.on('exit', next);
    };
    next();
  });
  await Promise.all(Array.from({ length: threads }, run));

  for (const b of base) {
    const g = got.get(b.level.id);
    // Two wins count as different ideas if they use different pieces, or put
    // one somewhere clearly else.
    const ideas = new Set(g.wins.map((w) => w.map((p) => `${p.kind}@${Math.round(p.x / 30)},${Math.round(p.y / 30)}`).sort().join('+')));
    const fewest = g.wins.reduce((m, w) => Math.min(m, w.length), 99);
    console.log(`${String(b.level.id).padStart(2)} ${b.level.name.padEnd(13)} ${b.faults.length ? 'FAIL ' + b.faults.join(', ') : 'ok'}`
      + `  ${b.secs.toFixed(1)}s, ${b.booms} booms, hp left ${b.spare}`
      + `  | random: ${g.wins.length}/${g.n} win, ${ideas.size} ideas${g.wins.length ? `, fewest pieces ${fewest} (par ${b.level.par})` : ''}`
      + (g.loose ? `  | right idea, up to ${SNAP * 2} cells off: ${Math.round((g.near * 100) / g.loose)}%` : ''));
  }
  // Setups that beat par are either a clever trick or a leak. Look at them.
  for (const b of base) {
    const cheap = got.get(b.level.id).wins.filter((w) => !b.level.moves && w.length < b.level.par).slice(0, 4);
    for (const w of cheap) console.log(`   under par on ${b.level.id}: ${w.map((p) => `${p.kind}:${p.x}:${p.y}`).join(' ')}`);
  }
  if (bad) { console.error(`${bad} problem(s)`); process.exit(1); }
  console.log('all levels hold');
}
