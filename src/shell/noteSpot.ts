// Where a new note goes: where it's wanted, or the nearest spot not on top of another note or a card. A note may sit on
// a screen (that's what people use them for), but a second one at the same place would hide the first.

import { type Board, NOTE_SIZE, type Note } from '../model/board.ts';
import { boxesOverlap, noteBox } from '../model/freeSpace.ts';
import { headingBox } from '../model/headings.ts';
import { DOC_HEIGHT, type Heights } from '../model/shapes.ts';
import type { Box } from '../model/viewport.ts';

/** How far apart the spots tried are, on screen: the same step at any zoom. In world px it is bounded, so far out the
 * step is no finer than a note and zoomed in no coarser than a note's height. */
const STEP = 48;
const MIN_STEP = 6;
const MAX_STEP = 120;
/** Rings of spots, out from the wanted one, before the spot beside everything else is taken. Far beyond any board. */
const MAX_RINGS = 20000;

/** What the person is looking at: the clear part of the viewport in world px, and the zoom. */
export interface NoteView {
  area: Box;
  z: number;
  /** What else a spot in sight must do to be taken, so that nothing moves the note out of sight afterwards. */
  allows?: (box: Box) => boolean;
}

/** The offsets on the ring `r` steps out, nearest the middle first. */
function ring(r: number, step: number): Array<{ x: number; y: number }> {
  if (r === 0) return [{ x: 0, y: 0 }];
  const spots: Array<{ x: number; y: number }> = [];
  for (let i = -r; i <= r; i++) {
    spots.push({ x: i * step, y: -r * step }, { x: i * step, y: r * step });
    if (Math.abs(i) < r) spots.push({ x: -r * step, y: i * step }, { x: r * step, y: i * step });
  }
  return spots.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
}

const within = (inner: Box, outer: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/**
 * The top left for a new note wanted at (x, y), moved to the nearest spot clear of the board's notes and cards. With
 * the view given, a spot in sight comes first, however far from the wanted one it is, since a note out of sight takes
 * the typing unseen. The search has no end until a spot is clear: it never gives a taken one.
 */
export function freeNoteSpot(
  board: Board,
  heights: Heights,
  x: number,
  y: number,
  view?: NoteView,
): { x: number; y: number } {
  const taken = [
    ...board.notes.map((n) => noteBox(n, heights[n.id] ?? NOTE_SIZE.height)),
    ...(board.docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: heights[d.id] ?? DOC_HEIGHT })),
    ...(board.headings ?? []).map(headingBox),
  ];
  const boxAt = (at: { x: number; y: number }) =>
    noteBox({ id: '', x: at.x, y: at.y, runs: [] } as Note, NOTE_SIZE.height);
  const clear = (at: { x: number; y: number }) => {
    const probe = boxAt(at);
    return taken.every((t) => !boxesOverlap(probe, t));
  };
  const step = Math.min(MAX_STEP, Math.max(MIN_STEP, STEP / (view?.z ?? 1)));
  const search = (rings: number, accept: (at: { x: number; y: number }) => boolean) => {
    for (let r = 0; r < rings; r++) {
      for (const o of ring(r, step)) {
        const at = { x: x + o.x, y: y + o.y };
        if (accept(at)) return at;
      }
    }
    return null;
  };
  if (view) {
    // Only so far as the view reaches from the wanted spot: past that nothing is in it.
    const far = Math.max(view.area.width, view.area.height) + Math.hypot(x - view.area.x, y - view.area.y);
    const allows = view.allows ?? (() => true);
    const inSight = search(Math.ceil(far / step) + 1, (at) => {
      const box = boxAt(at);
      return clear(at) && within(box, view.area) && allows(box);
    });
    if (inSight) return inSight;
  }
  const found = search(MAX_RINGS, clear);
  if (found) return found;
  // Never reached on any real board; still never a taken spot: beside everything.
  const right = Math.max(x, ...taken.map((t) => t.x + t.width));
  return { x: right + STEP, y };
}
