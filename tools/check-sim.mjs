// The pixel world on its own: same setup, same ending; nothing leaks; fast.
//   node tools/check-sim.mjs

import { createSim, step, hash, fork, addPiece, settle, pourStep, SNAP, W, H } from '../src/sim.js';
import { LEVELS } from '../src/levels.js';
import { EMPTY, STONE, WOOD, OIL, WATER, ICE, POWDER, FUSE } from '../src/materials.js';

let bad = 0;
const ok = (name, pass, note = '') => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); };
const lab = (draw, extra = {}) => createSim({ id: 99, match: [60, 5], draw(b) { b.vault(100, 2, 14, 14); draw(b); }, ...extra });
const count = (s, m) => { let n = 0; for (const c of s.mat) if (c === m) n++; return n + s.fm.subarray(0, s.fly).filter((x) => x === m).length; };
const run = (s, n) => { for (let k = 0; k < n; k++) { step(s); s.events.length = 0; } return s; };

{ // Repeatable, run in full on every level.
  let same = true;
  for (const l of LEVELS) {
    const p = l.solution.map(([kind, x, y]) => ({ kind, x, y }));
    if (hash(run(createSim(l, p), 700)) !== hash(run(fork(createSim(l, p)), 700))) same = false;
  }
  ok('same setup, same ending', same);
}
{ // What the player sees while setting up is what the match finds.
  let slow = 0;
  let lost = 0;
  let shifted = 0;
  let restless = 0;
  let r = 12345;
  const rnd = (n) => { r = (r * 16807) % 2147483647; return r % n; };
  for (const l of LEVELS) {
    const base = createSim(l);
    for (let k = 0; k < 25; k++) {
      const p = { kind: l.tray[rnd(l.tray.length)], x: rnd(W / SNAP) * SNAP, y: rnd(H / SNAP) * SNAP };
      const s = fork(base);
      if (!addPiece(s, p, 1)) continue;
      const before = s.own.filter(Boolean).length;
      const t = performance.now();
      settle(s);
      slow = Math.max(slow, performance.now() - t);
      if (s.pass > 900) restless++;
      if (s.own.filter(Boolean).length !== before) lost++;
      // Dropped live, one moment at a time, it must end up exactly the same.
      const live = createSim(l, [p], { live: true });
      while (pourStep(live));
      if (hash(live) !== hash(createSim(l, [p])) || hash(live) !== hash(s)) shifted++;
    }
  }
  ok('the preview is what you get', !shifted && !lost, `${shifted} differ, ${lost} lose cells`);
  ok('everything comes to rest', !restless, `${restless} still moving`);
  // Spread over frames in the game, so this is how long it takes to show, not a stutter.
  ok('the preview is quick', slow < 150, `slowest ${slow.toFixed(1)} ms`);
  // And lighting it must not make dry powder shift.
  const l = LEVELS[0];
  const s = createSim(l, [{ kind: 'powder', x: 57, y: 60 }]);
  const was = s.mat.slice();
  run(s, 39);
  ok('settled powder stays put', s.mat.every((m, i) => m === was[i]));
}
{ // With no fire about, nothing appears or vanishes.
  const s = lab((b) => {
    b.rect(STONE, 20, 60, 3, 110); b.rect(STONE, 77, 60, 3, 110); b.rect(STONE, 20, 170, 60, 4);
    b.rect(WATER, 24, 60, 40, 20); b.rect(OIL, 30, 120, 40, 15); b.rect(POWDER, 40, 30, 20, 20);
  });
  const a = [WATER, OIL, POWDER].map((m) => count(s, m));
  run(s, 39);
  for (let k = 0; k < 900; k++) { s.tick = 200 + (k & 1); step(s); s.state = 'run'; }
  ok('nothing leaks', [WATER, OIL, POWDER].every((m, k) => count(s, m) === a[k]), a.join(','));
  const mean = (m) => { let y = 0; let n = 0; s.mat.forEach((c, i) => { if (c === m) { y += (i / W) | 0; n++; } }); return y / n; };
  ok('oil floats, powder sinks', mean(OIL) < mean(WATER) && mean(WATER) < mean(POWDER), [OIL, WATER, POWDER].map((m) => mean(m).toFixed(0)).join(' < '));
}
{ // Wet powder stays quiet, dry powder does not.
  const pit = (m) => lab((b) => { b.rect(STONE, 40, 60, 40, 30); b.rect(EMPTY, 50, 60, 20, 20); b.rect(POWDER, 50, 70, 20, 10); b.rect(m, 50, 62, 20, 8); b.fuse([60, 7], [60, 62]); });
  ok('wet powder will not fire', run(pit(WATER), 600).booms === 0);
  ok('dry powder fires', run(pit(EMPTY), 1).booms === 0 && run(pit(OIL), 600).booms > 0);
}
{ // Heat melts ice; wood burns away; stone does not.
  const s = run(lab((b) => { b.fuse([60, 7], [60, 60]); b.rect(WOOD, 50, 60, 24, 4); b.rect(ICE, 50, 50, 8, 10); b.rect(STONE, 74, 60, 10, 4); }), 900);
  ok('ice melts, wood burns, stone stays', count(s, ICE) < 40 && count(s, WOOD) < 20 && count(s, STONE) === 40, `ice ${count(s, ICE)} wood ${count(s, WOOD)} stone ${count(s, STONE)}`);
  ok('cord burns away', count(s, FUSE) === 0);
}
{ // Speed, on the busiest level.
  const l = LEVELS[9];
  const p = l.solution.map(([kind, x, y]) => ({ kind, x, y }));
  const t = [];
  for (let r = 0; r < 3; r++) { const s = createSim(l, p); for (let k = 0; k < 900; k++) { const a = performance.now(); step(s); t.push(performance.now() - a); s.events.length = 0; } }
  t.sort((a, b) => a - b);
  const p99 = t[(t.length * 0.99) | 0];
  ok('fast enough', p99 < 4, `${W}x${H}: middle ${t[t.length >> 1].toFixed(2)} ms, slowest 1% ${p99.toFixed(2)} ms a step`);
}
process.exit(bad ? 1 : 0);
