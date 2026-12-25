// The pixel world on its own: same setup, same ending; nothing leaks; fast.
//   node tools/check-sim.mjs

import { createSim, step, hash, fork, addPiece, settle, pourStep, doMove, dropLive, tapGadget, fling, SNAP, W, H } from '../src/sim.js';
import { LEVELS } from '../src/levels.js';
import { EMPTY, STONE, WOOD, FIRE, OIL, WATER, ICE, POWDER, FUSE, GAS, SALT, COPPER, GLASS, HEAVY, GATE, IRON } from '../src/materials.js';

let bad = 0;
const ok = (name, pass, note = '') => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${note ? '  ' + note : ''}`); };
const lab = (draw, extra = {}) => createSim({ id: 99, match: [60, 5], draw(b) { b.vault(100, 2, 14, 14); draw(b); }, ...extra });
const count = (s, m) => { let n = 0; for (const c of s.mat) if (c === m) n++; return n + s.fm.subarray(0, s.fly).filter((x) => x === m).length; };
const run = (s, n) => { for (let k = 0; k < n; k++) { step(s); s.events.length = 0; } return s; };

{ // Repeatable, run in full on every level.
  let same = true;
  for (const l of LEVELS) {
    const p = l.solution.map(([kind, x, y]) => ({ kind, x, y }));
    // Live levels are played with their moves, once straight and once on a copy.
    const play = (s) => { const m = [...(l.moves || [])]; while (s.tick < 700 && s.state === 'run') { while (m.length && m[0][0] <= s.tick) doMove(s, m.shift()); step(s); s.events.length = 0; } return hash(s); };
    if (play(createSim(l, p)) !== play(fork(createSim(l, p)))) same = false;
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
    if (!l.tray.length) continue;
    const base = createSim(l);
    for (let k = 0; k < 25; k++) {
      const p = { kind: l.tray[rnd(l.tray.length)], x: rnd(W / SNAP) * SNAP, y: rnd(H / SNAP) * SNAP };
      const s = fork(base);
      if (!addPiece(s, p, 1)) continue;
      const before = s.mat.filter(Boolean).length;
      const t = performance.now();
      settle(s);
      slow = Math.max(slow, performance.now() - t);
      if (s.pass > 900) restless++;
      if (s.mat.filter(Boolean).length !== before && p.kind !== 'gas') lost++;
      // Dropped live, one moment at a time, it must end up exactly the same.
      const live = createSim(l, [p], { live: true });
      while (pourStep(live));
      if (hash(live) !== hash(createSim(l, [p])) || hash(live) !== hash(s)) shifted++;
    }
  }
  ok('what you see settle is what gets lit', !shifted && !lost, `${shifted} differ, ${lost} lose cells`);
  ok('everything comes to rest', !restless, `${restless} still moving`);
  // Spread over frames in the game, so this is how long it takes to show, not a stutter.
  ok('settling is quick', slow < 150, `slowest ${slow.toFixed(1)} ms`);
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
{ // Gas is water upside down.
  const room = (b) => { b.rect(STONE, 20, 60, 70, 4); b.rect(STONE, 20, 64, 4, 20); b.rect(STONE, 86, 64, 4, 20); };
  const s = createSim({ id: 99, match: [60, 5], draw(b) { b.vault(100, 2, 14, 14); room(b); } }, [{ kind: 'gas', x: 54, y: 120 }]);
  const ys = []; s.mat.forEach((m, i) => { if (m === GAS) ys.push((i / W) | 0); });
  ok('gas pools under a ceiling', ys.length > 140 && Math.max(...ys) < 70, `${ys.length} cells, down to ${Math.max(...ys)}`);
  const open = createSim({ id: 99, match: [60, 5], draw(b) { b.vault(100, 2, 14, 14); } }, [{ kind: 'gas', x: 54, y: 120 }]);
  ok('gas in the open is gone', count(open, GAS) === 0);
  const flash = run(lab((b) => { room(b); b.rect(GAS, 24, 64, 62, 3); b.fuse([60, 7], [92, 7], [92, 100], [80, 100], [80, 66]); b.fuse([28, 66], [28, 110]); }), 900);
  ok('fire runs along gas', count(flash, GAS) === 0 && count(flash, FUSE) === 0);
}
{ // Firesalt: fire does nothing, water sets it off, and steam counts as water.
  const cup = (m) => lab((b) => { b.rect(STONE, 40, 60, 40, 30); b.rect(EMPTY, 50, 60, 20, 20); b.rect(SALT, 50, 72, 20, 8); if (m) b.rect(m, 50, 62, 20, 6); b.fuse([60, 7], [60, 71]); });
  ok('fire does not light firesalt', count(run(cup(0), 600), SALT) === 160);
  const wetted = lab((b) => { b.rect(STONE, 40, 90, 40, 30); b.rect(EMPTY, 50, 90, 20, 20); b.rect(SALT, 50, 102, 20, 8); b.rect(WATER, 60, 62, 10, 6); b.fuse([49, 88], [30, 88], [30, 120]); b.fuse([50, 90], [49, 88]); });
  run(wetted, 700);
  ok('water lights firesalt', count(wetted, SALT) < 20 && count(wetted, FUSE) < 10, `salt ${count(wetted, SALT)} cord ${count(wetted, FUSE)}`);
}
{ // Water against one side of a cord soaks both of its cells.
  const s = lab((b) => { b.rect(STONE, 50, 80, 20, 40); b.rect(EMPTY, 53, 80, 14, 38); b.rect(WATER, 53, 90, 14, 28); b.fuse([60, 7], [48, 7], [48, 78], [52, 78], [52, 116]); });
  run(s, 900);
  ok('a soaked cord will not burn', count(s, FUSE) > 40, `${count(s, FUSE)} cells left`);
}
{ // Copper carries heat through water and then cools down.
  const s = lab((b) => { b.rect(STONE, 20, 80, 80, 30); b.rect(EMPTY, 40, 80, 40, 20); b.rect(WATER, 40, 80, 40, 20); b.rect(COPPER, 34, 78, 52, 3); b.fuse([60, 7], [30, 7], [30, 78], [34, 78]); b.fuse([86, 78], [96, 78], [96, 60]); });
  run(s, 1200);
  ok('copper carries heat over water', count(s, FUSE) === 0 && s.state === 'lost');
}
{ // A weight falls when its cord burns, and smashes glass.
  const s = lab((b) => { b.fuse([60, 7], [60, 40]); b.block(HEAVY, 54, 41, 14, 10, true); b.rect(GLASS, 40, 120, 40, 3); b.rect(STONE, 30, 150, 60, 5); });
  const top = () => (s.mat.indexOf(HEAVY) / W) | 0;
  run(s, 60);
  const before = top();
  run(s, 500);
  ok('weights hang, fall and smash glass', before === 41 && top() === 140 && count(s, GLASS) === 0, `${before} to ${top()}, glass ${count(s, GLASS)}`);
}
{ // A plate opens its gate, and only when something lies on it.
  const yard = (kind) => run(createSim({ id: 99, match: [60, 5], draw(b) { b.vault(100, 2, 14, 14); b.rect(STONE, 0, 150, 120, 10); b.plate(30, 150, 20, [80, 120, 4, 30]); } }, kind ? [{ kind, x: 39, y: 120 }] : []), 129);
  ok('plates work the gate', count(yard(), GATE) === 120 && count(yard('stone'), GATE) === 0);
}
{ // Stone raises the liquid it sinks in.
  const l = { id: 99, match: [60, 5], draw(b) { b.vault(100, 2, 14, 14); b.rect(IRON, 40, 100, 3, 60); b.rect(IRON, 74, 100, 3, 60); b.rect(IRON, 40, 157, 37, 3); b.rect(OIL, 43, 130, 31, 27); } };
  const top = (s) => (s.mat.indexOf(OIL) / W) | 0;
  const stones = [120, 111, 102].map((y) => ({ kind: 'stone', x: 57, y }));
  ok('stone raises the oil', top(createSim(l, stones)) <= 120 && count(createSim(l, stones), OIL) === 31 * 27, `${top(createSim(l))} to ${top(createSim(l, stones))}`);
}
{ // Things to do while it burns.
  const yard = (draw, extra) => { const s = lab((b) => { b.rect(STONE, 0, 150, 120, 10); draw(b); }, { live: true, ...extra }); run(s, 41); return s; };
  const v = yard((b) => b.valve(40, 60, WATER, 50, 2));
  run(v, 60);
  const shut = count(v, WATER);
  tapGadget(v, 0); run(v, 10); tapGadget(v, 0);
  const some = v.gads[0].left;
  run(v, 60);
  const held = v.gads[0].left === some && some < 50;
  tapGadget(v, 0); run(v, 60);
  ok('valves open, close and run dry', shut === 0 && held && count(v, WATER) === 50 && !tapGadget(v, 0), `${some} left when shut`);

  const g = yard((b) => { b.bellows(20, 100, 1, 40, 13); b.rect(STONE, 20, 90, 70, 4); b.rect(GAS, 26, 96, 6, 6); });
  tapGadget(g, 0); run(g, 12);
  const far = g.mat.reduce((m, c, i) => (c === GAS ? Math.max(m, i % W) : m), 0);
  ok('bellows push gas, and rest between puffs', far > 44 && !tapGadget(g, 0) && (run(g, 40), tapGadget(g, 0)), `reached ${far}`);
  const w = yard((b) => { b.bellows(20, 100, 1, 40, 13); b.rect(IRON, 40, 80, 2, 40); b.rect(STONE, 20, 90, 70, 4); b.rect(GAS, 26, 96, 6, 6); });
  tapGadget(w, 0); run(w, 20);
  ok('no wind through walls', !w.mat.some((c, i) => c === GAS && i % W > 41));

  const side = (tap) => { const s = yard((b) => { b.tilt(60, 100, 13, 1); b.rect(STONE, 59, 104, 3, 46); }); if (tap) tapGadget(s, 0); for (let k = 0; k < 40; k++) { s.mat[70 * W + 60] = WATER; run(s, 3); } run(s, 14); let l = 0; let r = 0; s.mat.forEach((c, i) => { if (c === WATER && i < 148 * W) return; if (c === WATER) { if (i % W < 60) l++; else r++; } }); return [l, r]; };
  ok('trays send things one way, then the other', side(false)[0] === 0 && side(true)[1] === 0, `${side(false)} and ${side(true)}`);
  const t = yard((b) => { b.tilt(60, 100, 13, 1); b.rect(OIL, 50, 80, 20, 5); });
  run(t, 20);
  const iron = count(t, IRON);
  for (let k = 0; k < 9; k++) { tapGadget(t, 0); run(t, 5); }
  ok('a tipping tray loses nothing', count(t, OIL) === 100 && count(t, IRON) === iron, `${count(t, OIL)} oil`);

  const e = yard((b) => { b.rect(WOOD, 90, 70, 6, 80); }, { sparks: 2, match: [20, 100] });
  const threw = fling(e, 420, -300);
  run(e, 90);
  ok('a thrown spark lights wood', threw && e.sparks === 1 && e.mat.some((c, i) => c === FIRE || (c === WOOD && e.aux[i])));
  const h = yard((b) => { b.rect(STONE, 60, 140, 60, 10); b.rect(WATER, 60, 134, 60, 6); }, { sparks: 1, match: [20, 100] });
  fling(h, 420, -300); run(h, 160);
  ok('water puts a spark out, and then it is over', h.doused > 0 && h.embers.length === 0 && h.state === 'lost', h.state);

  const d = yard((b) => { b.rect(WATER, 40, 140, 30, 10); });
  const wet = count(d, WATER);
  const fits = dropLive(d, { kind: 'wood', x: 60, y: 90 }, 1);
  const inWall = dropLive(d, { kind: 'wood', x: 60, y: 156 }, 2);
  run(d, 200);
  ok('pieces dropped live fall and stay whole', fits && !inWall && count(d, WOOD) === 132 && count(d, WATER) === wet, `${count(d, WOOD)} wood, ${count(d, WATER)} of ${wet} water`);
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
