// Where a new note goes: where it's wanted, or the nearest spot not on top of another note or a card. A note may sit on
// a screen (that's what people use them for), but a second one at the same place would hide the first.

import { type Board, NOTE_SIZE, type Note } from './board.ts';
import { boxesOverlap, noteBox } from './freeSpace.ts';
import { DOC_HEIGHT, type Heights } from './shapes.ts';

/** How far apart the spots tried are, and how many steps out from the wanted one. */
const STEP = 48;
const REACH = 12;

/** The offsets tried, nearest first. */
const OFFSETS = (() => {
  const all: Array<{ x: number; y: number }> = [];
  for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) all.push({ x: i * STEP, y: j * STEP });
  return all.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
})();

/** The top left for a new note wanted at (x, y), moved to the nearest spot clear of the board's notes and cards. */
export function freeNoteSpot(board: Board, heights: Heights, x: number, y: number): { x: number; y: number } {
  const taken = [
    ...board.notes.map((n) => noteBox(n, heights[n.id] ?? NOTE_SIZE.height)),
    ...(board.docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: heights[d.id] ?? DOC_HEIGHT })),
  ];
  const at = OFFSETS.find((o) => {
    const probe = noteBox({ id: '', x: x + o.x, y: y + o.y, runs: [] } as Note, NOTE_SIZE.height);
    return taken.every((t) => !boxesOverlap(probe, t));
  });
  return at ? { x: x + at.x, y: y + at.y } : { x, y };
}
