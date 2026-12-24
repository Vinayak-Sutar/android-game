// Dragging pieces, with a thumb.
//
// The piece floats above the finger so it is never hidden, snaps to a coarse
// grid, and hops to the nearest spot that fits. No rotating, no pixel hunting.

import { W, H, SNAP, buildLevel, pieceCells } from './sim.js';
import { eachPieceCell } from './materials.js';

const board = document.getElementById('board');
const LIFT = 58;                               // CSS pixels above a finger

/**
 * game: { level, pieces, canEdit(), changed(), picked(), placed(), refused(),
 *         tapMatch(), tapBoard() }
 */
export function setupInput(game) {
  let drag = null;                             // { kind, dx, dy, x, y, at, touch, from }

  const toCell = (ev) => {
    const r = board.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H, scale: H / r.height };
  };

  /** The nearest snapped spot that fits, close to (x, y). */
  function settle(kind, x, y) {
    const { mat } = buildLevel(game.level);
    for (const p of game.pieces) for (const i of pieceCells(mat, game.level, p.kind, p.x, p.y) || []) mat[i] = 1;
    const sx = Math.round(x / SNAP) * SNAP;
    const sy = Math.round(y / SNAP) * SNAP;
    let best = null;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const cx = sx + i * SNAP;
        const cy = sy + j * SNAP;
        const d = (cx - x) ** 2 + (cy - y) ** 2;
        if ((best && d >= best.d) || !pieceCells(mat, game.level, kind, cx, cy)) continue;
        best = { x: cx, y: cy, d };
      }
    }
    return best;
  }

  function begin(ev, kind, dx, dy) {
    drag = { kind, dx, dy, touch: ev.pointerType !== 'mouse', id: ev.pointerId, moved: 0, sx: ev.clientX, sy: ev.clientY };
    game.picked();
    move(ev);
  }

  function move(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    drag.moved = Math.max(drag.moved, Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy));
    const c = toCell(ev);
    // Ease the lift in, so picking up a placed piece does not make it jump.
    const lift = drag.touch ? LIFT * Math.min(1, drag.moved / 40) * c.scale : 0;
    drag.x = c.x - drag.dx;
    drag.y = c.y - drag.dy - lift;
    const inside = drag.x > -6 && drag.x < W + 6 && drag.y > -8 && drag.y < H + 2;
    drag.at = inside ? settle(drag.kind, drag.x, drag.y) : null;
    ev.preventDefault();
  }

  function end(ev, cancelled) {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!cancelled && d.at) { game.pieces.push({ kind: d.kind, x: d.at.x, y: d.at.y }); game.placed(d.at); } else game.refused(d.y < H);
    game.changed();
  }

  document.getElementById('tray').addEventListener('pointerdown', (ev) => {
    const slot = ev.target.closest('[data-kind]');
    if (!slot || slot.classList.contains('used') || !game.canEdit() || drag) return;
    begin(ev, slot.dataset.kind, 0, 0);
    game.changed(slot.dataset.kind);
  });

  board.addEventListener('pointerdown', (ev) => {
    if (drag) return;
    if (!game.canEdit()) { game.tapBoard(); return; }
    const c = toCell(ev);
    // A placed piece first, then the match. Both have generous edges.
    let hit = -1;
    let near = 36;
    game.pieces.forEach((p, k) => {
      eachPieceCell(p.kind, p.x, p.y, (x, y) => {
        const d = (x - c.x) ** 2 + (y - c.y) ** 2;
        if (d < near) { near = d; hit = k; }
      });
    });
    if (hit >= 0) {
      const [p] = game.pieces.splice(hit, 1);
      begin(ev, p.kind, c.x - p.x, c.y - p.y);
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

  return { get ghost() { return drag; }, drop() { drag = null; } };
}
