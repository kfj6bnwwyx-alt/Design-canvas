// Something on the board being dragged, or its edge. While the pointer moves it's drawn where it is now, and what
// follows it (lines, comment pins, Claude's marker, the rest of a size set) follows, but the board itself changes once,
// on release: one save and one step to undo, and nothing else in the shell draws again on every move of the pointer.
// Each drag has a key of its own, so two pointers can drag two things at once; undo or Esc mid-drag cancels them all.

import type { Board, CanvasItem } from '../model/board.ts';
import { withDocPatched, withHeadingPatched, withNotePatched } from '../model/boardChanges.ts';
import { withFrameMoved } from '../model/sizeSets.ts';
import type { Size } from '../model/viewport.ts';

/** Where the dragged thing is now; `alone`: a screen leaving its size set behind. */
export interface Moving {
  item: CanvasItem;
  x: number;
  y: number;
  alone?: boolean;
}

/** A screen's height, or a document card's width, as its edge is dragged. */
interface Sizing {
  item: { kind: 'frame' | 'doc'; id: string };
  size: number;
}

export type Change = Moving | Sizing;

export interface Point {
  x: number;
  y: number;
}

const isSizing = (c: Change): c is Sizing => 'size' in c;

/** `b` with `item` moved to (x, y): a screen takes its size set with it unless it moves `alone`. */
export function movedOnBoard(b: Board, { item, x, y, alone }: Moving): Board {
  if (item.kind === 'frame') return withFrameMoved(b, item.id, { x, y }, alone);
  if (item.kind === 'note') return withNotePatched(b, item.id, { x, y });
  if (item.kind === 'doc') return withDocPatched(b, item.id, { x, y });
  if (item.kind === 'heading') return withHeadingPatched(b, item.id, { x, y });
  // A connector has no position of its own: its ends move, by their handles or with what they're attached to.
  return b;
}

/** `b` with a screen's height or a card's width set to what its edge is dragged to. */
export function sizedOnBoard(b: Board, { item, size }: Sizing): Board {
  if (item.kind === 'doc') return withDocPatched(b, item.id, { width: size });
  return { ...b, frames: b.frames.map((f) => (f.id === item.id ? { ...f, height: size } : f)) };
}

/** `b` with every change made. Each is to a place or a size, not by an amount, so making one twice changes nothing. */
function changedOnBoard(b: Board, changes: Iterable<Change>): Board {
  let out = b;
  for (const c of changes) out = isSizing(c) ? sizedOnBoard(out, c) : movedOnBoard(out, c);
  return out;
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
  compare(from.headings, to.headings);
  return out;
}

/** The sizes the board is drawn at, less those of screens whose height is being dragged: theirs is on the board. */
export function sizesWithout(sizes: Record<string, Size>, changes: Iterable<Change>): Record<string, Size> {
  let out = sizes;
  for (const c of changes) {
    if (!isSizing(c) || c.item.kind !== 'frame' || !Object.hasOwn(out, c.item.id)) continue;
    const { [c.item.id]: _dragged, ...rest } = out;
    out = rest;
  }
  return out;
}

interface Drawn {
  /** The board it was drawn from, and that board as it's drawn now. */
  from: Board;
  shown: Board;
  placed: Record<string, Point>;
  sized: Record<string, number>;
}

interface Drag {
  change: Change | null;
  /** Lets go of the pointer without putting anything on the board. */
  cancel: () => void;
  /** The pointer's up: what it held is on the board, only drawn here until the drag ends. */
  released: boolean;
}

type Listener = () => void;

interface ItemDrag {
  /** A drag starts: its key, for what it changes and when it ends. `cancel` stops it following the pointer. */
  begin: (cancel: () => void) => number;
  /** The thing this drag holds is now here, or this size, on `board`. */
  change: (board: Board, key: number, change: Change) => void;
  /** The pointer's let go and what it held is on the board: past cancelling, though drawn until it ends. */
  release: (key: number) => void;
  /** This drag is over: draw what it held as the board has it. */
  end: (key: number) => void;
  /** Undo or Esc: stop every drag still held, with nothing put on the board. Whether there were any. */
  cancel: () => boolean;
  /** The board as it's drawn: `board` with what's being dragged where it is now. */
  shown: (board: Board) => Board;
  /** The sizes the board is drawn at, while a screen's height is dragged. */
  shownSizes: (sizes: Record<string, Size>) => Record<string, Size>;
  /** Where the thing with this id is drawn while it's dragged, or null. */
  placed: (id: string) => Point | null;
  /** The height of a screen, or the width of a card, while its edge is dragged; or null. */
  sized: (id: string) => number | null;
  subscribe: (listener: Listener) => () => void;
  /** Changes on each move: what `useSyncExternalStore` watches. */
  version: () => number;
}

export function itemDragStore(): ItemDrag {
  const drags = new Map<number, Drag>();
  let drawn: Drawn | null = null;
  let version = 0;
  let nextKey = 1;
  const listeners = new Set<Listener>();
  const changes = () => [...drags.values()].flatMap((d) => (d.change ? [d.change] : []));
  const redraw = (board: Board | undefined) => {
    const all = changes();
    if (!board || all.length === 0) drawn = null;
    else {
      const shown = changedOnBoard(board, all);
      const sized: Record<string, number> = {};
      for (const c of all) if (isSizing(c)) sized[c.item.id] = c.size;
      drawn = { from: board, shown, placed: movedBetween(board, shown), sized };
    }
    version++;
    for (const l of listeners) l();
  };
  return {
    begin: (cancel) => {
      const key = nextKey++;
      drags.set(key, { change: null, cancel, released: false });
      return key;
    },
    change: (board, key, change) => {
      const drag = drags.get(key);
      if (!drag) return;
      drag.change = change;
      redraw(board);
    },
    release: (key) => {
      const drag = drags.get(key);
      if (drag) drag.released = true;
    },
    end: (key) => {
      if (!drags.delete(key)) return;
      redraw(drawn?.from);
    },
    cancel: () => {
      const held = [...drags].filter(([, d]) => !d.released);
      if (held.length === 0) return false;
      for (const [key] of held) drags.delete(key);
      for (const [, d] of held) d.cancel();
      redraw(drawn?.from);
      return true;
    },
    shown: (board) => (!drawn ? board : board === drawn.from ? drawn.shown : changedOnBoard(board, changes())),
    shownSizes: (sizes) => (drawn ? sizesWithout(sizes, changes()) : sizes),
    placed: (id) => drawn?.placed[id] ?? null,
    sized: (id) => drawn?.sized[id] ?? null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}

/** The shell's own. */
export const itemDrag = itemDragStore();
