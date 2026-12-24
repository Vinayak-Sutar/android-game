// Plays every level without drawing it, across a few CPU threads.
//   node tools/check-levels.mjs [tries per level] [only this level]
//
// Must hold: doing nothing loses, the saved solution wins, and it wins the
// same way twice. Random setups then show how forgiving each level is.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { LEVELS } from '../src/levels.js';
import { createSim, step, hash, buildLevel, pieceCells, W, H, SNAP } from '../src/sim.js';

function play(level, pieces) {
  const s = createSim(level, pieces);
  while (s.state === 'run') { step(s); s.events.length = 0; }
  return s;
}

function randomSetup(level, rnd) {
  const tray = [...level.tray];
  const want = 1 + Math.floor(rnd() * tray.length);
  const { mat } = buildLevel(level);
  const out = [];
  while (out.length < want) {
    const [kind] = tray.splice(Math.floor(rnd() * tray.length), 1);
    for (let t = 0; t < 200; t++) {
      const x = Math.floor((rnd() * W) / SNAP) * SNAP;
      const y = Math.floor((rnd() * H) / SNAP) * SNAP;
      const cells = pieceCells(mat, level, kind, x, y);
      if (!cells) continue;
      for (const i of cells) mat[i] = 1;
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
    const p = randomSetup(level, rnd);
    const s = play(level, p);
    if (s.state === 'won') wins.push(p);
  }
  parentPort.postMessage({ id, tries, wins });
} else {
  const tries = Number(process.argv[2] ?? 240);
  const only = Number(process.argv[3] ?? 0);
  const levels = LEVELS.filter((l) => !only || l.id === only);
  let bad = 0;
  const base = levels.map((level) => {
    const sol = level.solution.map(([kind, x, y]) => ({ kind, x, y }));
    const a = play(level, sol);
    const b = play(level, sol);
    const none = play(level, []);
    const { mat } = buildLevel(level);
    const fits = sol.every((p) => {
      const c = pieceCells(mat, level, p.kind, p.x, p.y);
      for (const i of c || []) mat[i] = 1;
      return c && p.x % SNAP === 0 && p.y % SNAP === 0;
    });
    const tray = [...level.tray];
    const owned = sol.every((p) => { const i = tray.indexOf(p.kind); if (i < 0) return false; tray.splice(i, 1); return true; });
    const faults = [
      a.state !== 'won' && 'SOLUTION FAILS', none.state === 'won' && 'WINS WITH NOTHING',
      hash(a) !== hash(b) && 'NOT REPEATABLE', !fits && 'SOLUTION DOES NOT FIT', !owned && 'PIECE NOT IN TRAY',
      sol.length > level.par && 'SOLUTION OVER PAR',
    ].filter(Boolean);
    bad += faults.length;
    return { level, secs: a.tick / 60, booms: a.booms, spare: a.vaults.map((v) => v.hp), faults };
  });

  const threads = Math.max(2, Math.min(10, availableParallelism() - 4));
  const jobs = [];
  const parts = Math.max(1, Math.ceil((threads * 2) / levels.length));
  for (const l of levels) for (let k = 0; k < parts; k++) jobs.push({ id: l.id, tries: Math.ceil(tries / parts), seed: 1 + l.id * 1000 + k * 77 });
  const got = new Map(levels.map((l) => [l.id, { n: 0, wins: [] }]));
  const run = () => new Promise((done, fail) => {
    const next = () => {
      const job = tries && jobs.shift();
      if (!job) { done(); return; }
      const w = new Worker(new URL(import.meta.url), { workerData: job });
      w.on('message', (m) => { const g = got.get(m.id); g.n += m.tries; g.wins.push(...m.wins); });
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
      + `  | random: ${g.wins.length}/${g.n} win, ${ideas.size} ideas${g.wins.length ? `, fewest pieces ${fewest} (par ${b.level.par})` : ''}`);
  }
  // Setups that beat par are either a clever trick or a leak. Look at them.
  for (const b of base) {
    const cheap = got.get(b.level.id).wins.filter((w) => w.length < b.level.par).slice(0, 4);
    for (const w of cheap) console.log(`   under par on ${b.level.id}: ${w.map((p) => `${p.kind}:${p.x}:${p.y}`).join(' ')}`);
  }
  if (bad) { console.error(`${bad} problem(s)`); process.exit(1); }
  console.log('all levels hold');
}
