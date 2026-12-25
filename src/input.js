// Dragging pieces, with a thumb.
//
// The piece floats above the finger so it is never hidden, snaps to a coarse
// grid, and hops to the nearest spot that fits. No rotating, no pixel hunting.
// While it is held, only a shadow shows where it would come down. How it pours,
// what it touches and what will burn is for the player to find out.
//
// Once Flick is lit the tray still works: a piece let go then falls into the
// burning world for good. Gadgets answer to a tap. Where Flick can throw, a pull
// anywhere on the board aims him, like a catapult.

import { W, H, SNAP, pieceCells, gasAt } from './sim.js';
import * as view from './view.js';

const board = document.getElementById('board');
const LIFT = 58;                               // CSS pixels above a finger
const PULL = 120;                              // CSS pixels for the hardest throw
const HARD = 700;                              // and how hard that is

/**
 * game: { level, pieces, sim, canEdit(), changed(kind), settled(), dropped(world), picked(),
 *         refused(), tapMatch(), tapBoard(), canDrop(), canThrow(), dropLive(p), tapGadget(k), throwSpark(vx, vy) }
 */
export function setupInput(game) {
  // { kind, x, y } is what the finger holds, `at` the grid spot it would be let go at.
  let drag = null;
  let base = null;                             // the board without the held piece, null while it burns
  let aim = null;                              // { x, y, vx, vy } a throw being pulled back

  const toCell = (ev) => view.toCell(ev.clientX, ev.clientY);

  /** The nearest snapped spot that fits, close to (x, y). */
  function nearest(kind, x, y) {
    const mat = base ? base.mat : game.sim.mat;
    const free = base ? undefined : gasAt;
    const sx = Math.round(x / SNAP) * SNAP;
    const sy = Math.round(y / SNAP) * SNAP;
    let best = null;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const cx = sx + i * SNAP;
        const cy = sy + j * SNAP;
        const d = (cx - x) ** 2 + (cy - y) ** 2;
        if ((best && d >= best.d) || !pieceCells(mat, game.level, kind, cx, cy, free)) continue;
        best = { x: cx, y: cy, d };
      }
    }
    return best;
  }

  function begin(ev, kind, from) {
    drag = { kind, from, touch: ev.pointerType !== 'mouse', id: ev.pointerId, moved: 0, sx: ev.clientX, sy: ev.clientY, at: null };
    base = game.canEdit() ? game.settled() : null;
    drag.live = !base;
    game.picked();
    move(ev);
  }

  function pull(ev) {
    const dx = aim.sx - ev.clientX;
    const dy = aim.sy - ev.clientY;
    const far = Math.hypot(dx, dy);
    const k = (HARD * Math.min(1, far / PULL)) / Math.max(1, far);
    aim.vx = Math.round(dx * k);
    aim.vy = Math.round(dy * k);
    aim.far = far;
    ev.preventDefault();
  }

  function move(ev) {
    if (aim && ev.pointerId === aim.id) { pull(ev); return; }
    if (!drag || ev.pointerId !== drag.id) return;
    drag.moved = Math.max(drag.moved, Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy));
    const c = toCell(ev);
    // Ease the lift in, so picking up a placed piece does not make it jump.
    const lift = drag.touch ? LIFT * Math.min(1, drag.moved / 40) * c.scale : 0;
    drag.x = c.x;
    drag.y = c.y - lift;
    const inside = drag.x > -6 && drag.x < W + 6 && drag.y > -8 && drag.y < H + 2;
    drag.at = inside ? nearest(drag.kind, drag.x, drag.y) : null;
    ev.preventDefault();
  }

  function end(ev, cancelled) {
    if (aim && ev.pointerId === aim.id) {
      const a = aim;
      aim = null;
      if (cancelled) return;
      if (a.far >= 16) game.throwSpark(a.vx, a.vy); else if (a.onMatch && game.canEdit()) game.tapMatch();
      return;
    }
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    const world = base;
    if (d.live) {
      if (d.at) d.at = nearest(d.kind, d.x, d.y);            // the world has moved on since the finger did
      drag = null;
      if (cancelled || !d.at || !game.canDrop() || !game.dropLive({ kind: d.kind, x: d.at.x, y: d.at.y })) game.refused(d.y < H);
      game.redraw();
      return;
    }
    drag = null;
    base = null;
    if (d.from && (cancelled || d.moved < 8)) {              // only touched it: put it back
      game.pieces.splice(d.from.k, 0, d.from.p);
      game.changed();
      if (d.onMatch && !cancelled) game.tapMatch();          // a puddle lies at Flick's feet
    } else if (!cancelled && d.at) {
      game.pieces.push({ kind: d.kind, x: d.at.x, y: d.at.y });
      game.dropped(world);
    } else { game.refused(d.y < H); game.changed(); }
  }

  document.getElementById('tray').addEventListener('pointerdown', (ev) => {
    const slot = ev.target.closest('[data-kind]');
    if (!slot || slot.classList.contains('used') || !(game.canEdit() || game.canDrop()) || drag || aim) return;
    begin(ev, slot.dataset.kind, null);
    if (drag.live) game.redraw(); else game.changed(slot.dataset.kind);
  });

  board.addEventListener('pointerdown', (ev) => {
    if (drag || aim) return;
    const c = toCell(ev);
    // Gadgets come first, burning or not: they say so if it is too early.
    let gad = -1;
    let close = 14;
    if (game.canEdit() || game.canDrop()) {
      game.sim.gads.forEach((g, k) => {
        const at = view.handle(g);
        const d = Math.hypot(c.x - at.x, c.y - at.y);
        if (d < close) { close = d; gad = k; }
      });
    }
    if (gad >= 0) { game.tapGadget(gad); return; }
    const flick = view.feet(game.level);
    if (game.canThrow()) {
      aim = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, vx: 0, vy: 0, far: 0, onMatch: Math.hypot(c.x - flick.x, c.y - (flick.y - 9)) < 15 };
      game.picked();
      return;
    }
    if (!game.canEdit()) { game.tapBoard(); return; }
    // A placed piece first, by touching any part of its pile, then the match.
    let hit = 0;
    let near = 36;
    const { own } = game.sim;
    const x0 = Math.round(c.x);
    const y0 = Math.round(c.y);
    for (let y = Math.max(0, y0 - 6); y <= Math.min(H - 1, y0 + 6); y++) {
      for (let x = Math.max(0, x0 - 6); x <= Math.min(W - 1, x0 + 6); x++) {
        const d = (x - c.x) ** 2 + (y - c.y) ** 2;
        if (own[y * W + x] && own[y * W + x] < 100 && d < near) { near = d; hit = own[y * W + x]; }
      }
    }
    const onMatch = Math.hypot(c.x - flick.x, c.y - (flick.y - 9)) < 15;
    if (hit) {
      const [p] = game.pieces.splice(hit - 1, 1);
      begin(ev, p.kind, { p, k: hit - 1 });
      drag.onMatch = onMatch;
      game.changed(p.kind);
      return;
    }
    if (onMatch) game.tapMatch();
  });

  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', (ev) => end(ev, false));
  window.addEventListener('pointercancel', (ev) => end(ev, true));
  board.addEventListener('contextmenu', (ev) => ev.preventDefault());

  return {
    get ghost() { return drag; },
    get aim() { return aim && aim.far >= 16 ? aim : null; },
    drop() { drag = null; base = null; aim = null; },
  };
}
