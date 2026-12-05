// Something on the board being dragged. While it moves it's drawn where it is now, and what follows it (lines, comment
// pins, Claude's marker, the rest of a size set) follows, but the board itself changes once, on release: one save and
// one step to undo, and nothing else in the shell draws again on every move of the pointer.

import type { Board, CanvasItem } from './board.ts';
import { withDocPatched, withNotePatched } from './boardChanges.ts';
import { withFrameMoved } from './sizeSets.ts';

/** Where the dragged thing is now; `alone`: a screen leaving its size set behind. */
export interface Moving {
  item: CanvasItem;
  x: number;
  y: number;
  alone?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

/** `b` with `item` moved to (x, y): a screen takes its size set with it unless it moves `alone`. */
export function movedOnBoard(b: Board, { item, x, y, alone }: Moving): Board {
  if (item.kind === 'frame') return withFrameMoved(b, item.id, { x, y }, alone);
  if (item.kind === 'note') return withNotePatched(b, item.id, { x, y });
  if (item.kind === 'doc') return withDocPatched(b, item.id, { x, y });
  // A connector has no position of its own: its ends move, by their handles or with what they're attached to.
  return b;
}

type Placed = { id: string; x: number; y: number };

/** Where each thing that moved between `from` and `to` is now. */
export function movedBetween(from: Board, to: Board): Record<string, Point> {
  const out: Record<string, Point> = {};
  const compare = (before: Placed[] | undefined, after: Placed[] | undefined) => {
    const was = new Map((before ?? []).map((p) => [p.id, p]));
    for (const p of after ?? []) {
      const q = was.get(p.id);
      if (q && (q.x !== p.x || q.y !== p.y)) out[p.id] = { x: p.x, y: p.y };
    }
  };
  compare(from.frames, to.frames);
  compare(from.notes, to.notes);
  compare(from.docs, to.docs);
  return out;
}

interface DragState {
  moving: Moving;
  /** The board it was dragged from, and that board as it's drawn now. */
  from: Board;
  shown: Board;
  placed: Record<string, Point>;
}

type Listener = () => void;

export interface ItemDrag {
  /** The board as it's drawn: `board` with what's being dragged where it is now. */
  shown: (board: Board) => Board;
  /** Where the thing with this id is drawn while it's dragged, or null. */
  placed: (id: string) => Point | null;
  /** Something on `board` is now here. */
  move: (board: Board, moving: Moving) => void;
  /** The drag is over: draw the board as it is. */
  end: () => void;
  subscribe: (listener: Listener) => () => void;
  /** Changes on each move: what `useSyncExternalStore` watches. */
  version: () => number;
}

export function itemDragStore(): ItemDrag {
  let state: DragState | null = null;
  let version = 0;
  const listeners = new Set<Listener>();
  const changed = () => {
    version++;
    for (const l of listeners) l();
  };
  return {
    // Moving is to a place, not by an amount, so drawing it on a board that already has it there changes nothing.
    shown: (board) => (!state ? board : board === state.from ? state.shown : movedOnBoard(board, state.moving)),
    placed: (id) => state?.placed[id] ?? null,
    move: (board, moving) => {
      const shown = movedOnBoard(board, moving);
      state = { moving, from: board, shown, placed: movedBetween(board, shown) };
      changed();
    },
    end: () => {
      if (!state) return;
      state = null;
      changed();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}

/** The shell's own. */
export const itemDrag = itemDragStore();
