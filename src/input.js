// Dragging pieces, with a thumb.
//
// The piece floats above the finger so it is never hidden, snaps to a coarse
// grid, and hops to the nearest spot that fits. No rotating, no pixel hunting.
// While it is held, the board shows the pile or puddle it would become.

import { W, H, SNAP, addPiece, pourStep, fork, pieceCells, contacts, blastReach } from './sim.js';

const board = document.getElementById('board');
const LIFT = 58;                               // CSS pixels above a finger

/**
 * game: { level, pieces, sim, canEdit(), changed(kind), settled(), dropped(world), picked(),
 *         refused(), tapMatch(), tapBoard() }
 */
export function setupInput(game) {
  // { kind, x, y } is what the finger holds. `at` is the grid spot it would be
  // let go at, `land` what it would look like once it has come to rest there.
  let drag = null;
  let base = null;                             // the board without the held piece

  const toCell = (ev) => {
    const r = board.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H, scale: H / r.height };
  };

  /** The nearest snapped spot that fits, close to (x, y). */
  function nearest(kind, x, y) {
    const sx = Math.round(x / SNAP) * SNAP;
    const sy = Math.round(y / SNAP) * SNAP;
    let best = null;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const cx = sx + i * SNAP;
        const cy = sy + j * SNAP;
        const d = (cx - x) ** 2 + (cy - y) ** 2;
        if ((best && d >= best.d) || !pieceCells(base.mat, game.level, kind, cx, cy)) continue;
        best = { x: cx, y: cy, d };
      }
    }
    return best;
  }

  /**
   * Lets the piece go in a copy of the board, to show how it would settle.
   * Works for a few milliseconds a frame, so a slow phone sees it pour a little
   * later instead of the drag stuttering.
   */
  function landing(kind, at, was) {
    const s = was ? was.s : fork(base);
    const id = game.pieces.length + 1;
    if (!was) addPiece(s, { kind, x: at.x, y: at.y }, id);
    const until = performance.now() + 5;
    while (pourStep(s)) if (performance.now() > until) break;
    const cells = [];
    for (let i = 0; i < s.own.length; i++) if (s.own[i] === id) cells.push(i);
    return { s, cells, touch: contacts(s).filter((c) => c.id === id), reach: blastReach(s, id) };
  }

  function begin(ev, kind, from) {
    drag = { kind, from, touch: ev.pointerType !== 'mouse', id: ev.pointerId, moved: 0, sx: ev.clientX, sy: ev.clientY, at: null, land: null };
    base = game.settled();
    game.picked();
    move(ev);
  }

  function move(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    drag.moved = Math.max(drag.moved, Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy));
    const c = toCell(ev);
    // Ease the lift in, so picking up a placed piece does not make it jump.
    const lift = drag.touch ? LIFT * Math.min(1, drag.moved / 40) * c.scale : 0;
    drag.x = c.x;
    drag.y = c.y - lift;
    const inside = drag.x > -6 && drag.x < W + 6 && drag.y > -8 && drag.y < H + 2;
    const at = inside ? nearest(drag.kind, drag.x, drag.y) : null;
    if (!at || !drag.at || at.x !== drag.at.x || at.y !== drag.at.y) drag.land = null;
    drag.at = at;
    ev.preventDefault();
  }

  function end(ev, cancelled) {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    const world = base;
    drag = null;
    base = null;
    if (d.from && (cancelled || d.moved < 8)) {              // only touched it: put it back
      game.pieces.splice(d.from.k, 0, d.from.p);
      game.changed();
    } else if (!cancelled && d.at) {
      game.pieces.push({ kind: d.kind, x: d.at.x, y: d.at.y });
      game.dropped(world);
    } else { game.refused(d.y < H); game.changed(); }
  }

  document.getElementById('tray').addEventListener('pointerdown', (ev) => {
    const slot = ev.target.closest('[data-kind]');
    if (!slot || slot.classList.contains('used') || !game.canEdit() || drag) return;
    begin(ev, slot.dataset.kind, null);
    game.changed(slot.dataset.kind);
  });

  board.addEventListener('pointerdown', (ev) => {
    if (drag) return;
    if (!game.canEdit()) { game.tapBoard(); return; }
    const c = toCell(ev);
    // A placed piece first, by touching any part of its pile, then the match.
    let hit = 0;
    let near = 36;
    const { own } = game.sim;
    const x0 = Math.round(c.x);
    const y0 = Math.round(c.y);
    for (let y = Math.max(0, y0 - 6); y <= Math.min(H - 1, y0 + 6); y++) {
      for (let x = Math.max(0, x0 - 6); x <= Math.min(W - 1, x0 + 6); x++) {
        const d = (x - c.x) ** 2 + (y - c.y) ** 2;
        if (own[y * W + x] && d < near) { near = d; hit = own[y * W + x]; }
      }
    }
    if (hit) {
      const [p] = game.pieces.splice(hit - 1, 1);
      begin(ev, p.kind, { p, k: hit - 1 });
      game.changed(p.kind);
      return;
    }
    const [mx, my] = game.level.match;
    if (Math.hypot(c.x - mx, c.y - (my - 3)) < 14) game.tapMatch();
  });

  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', (ev) => end(ev, false));
  window.addEventListener('pointercancel', (ev) => end(ev, true));
  board.addEventListener('contextmenu', (ev) => ev.preventDefault());

  return {
    /** What is held right now. The landing is worked out here, at most once a frame. */
    get ghost() {
      if (drag && drag.at && !(drag.land && drag.land.s.still)) drag.land = landing(drag.kind, drag.at, drag.land);
      return drag;
    },
    drop() { drag = null; base = null; },
  };
}
