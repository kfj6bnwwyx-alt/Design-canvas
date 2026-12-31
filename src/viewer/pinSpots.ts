// Where comment pins go on a published board, in world px. A pin the canvas recorded sits on its screen; a thread
// left on the canvas sits at its own spot; a thread with neither is listed but has nowhere to point.

import type { PublishedBoard } from '../model/publishedBoard.ts';
import type { Thread } from '../shared/comment.ts';
import { docPinSpot } from '../shared/docPins.ts';

export interface PinSpot {
  thread: Thread;
  /** Its place in the board's threads, oldest first: what the pin and the list both show. */
  number: number;
  /** The screen it's on; null for a spot on the canvas. */
  screen: string | null;
  x: number;
  y: number;
  /** Its element was found by a fallback (its selector no longer finds it), so it may be the wrong one. */
  moved?: boolean;
}

/** Threads numbered by when they began, so a number stays put while threads are resolved or the list is reordered. */
export function numberThreads(threads: Thread[]): Map<string, number> {
  const oldestFirst = threads
    .map((t, i) => ({ t, i, at: Date.parse(t.createdAt) }))
    .sort((a, b) => (a.at || 0) - (b.at || 0) || a.i - b.i);
  return new Map(oldestFirst.map(({ t }, n) => [t.id, n + 1]));
}

export function pinSpots(board: PublishedBoard): PinSpot[] {
  const numbers = numberThreads(board.threads);
  const frames = new Map(board.board.frames.map((f) => [f.id, f]));
  const threads = new Map(board.threads.map((t) => [t.id, t]));
  const spots: PinSpot[] = [];
  const placed = new Set<string>();
  for (const pin of board.pins) {
    const frame = frames.get(pin.screen);
    const thread = threads.get(pin.thread);
    if (!frame || !thread) continue;
    placed.add(thread.id);
    spots.push({
      thread,
      number: numbers.get(thread.id) ?? 0,
      screen: frame.id,
      x: frame.x + pin.x,
      y: frame.y + pin.y,
    });
  }
  for (const thread of board.threads) {
    if (placed.has(thread.id) || thread.anchor.kind !== 'canvas') continue;
    spots.push({ thread, number: numbers.get(thread.id) ?? 0, screen: null, x: thread.anchor.x, y: thread.anchor.y });
  }
  addDocSpots(spots, board, numbers);
  return spots;
}

/** A thread on a whole document sits on its card, on each card the board has of it. */
function addDocSpots(spots: PinSpot[], board: PublishedBoard, numbers: Map<string, number>) {
  const seen = new Map<string, number>();
  for (const thread of board.threads) {
    const a = thread.anchor;
    if (a.kind !== 'doc') continue;
    const nth = seen.get(a.slug) ?? 0;
    seen.set(a.slug, nth + 1);
    for (const card of board.board.docs ?? []) {
      if (card.slug !== a.slug) continue;
      spots.push({ thread, number: numbers.get(thread.id) ?? 0, screen: null, ...docPinSpot(card, nth) });
    }
  }
}

/** The ids of threads with a pin somewhere. */
export const placedThreads = (spots: PinSpot[]): Set<string> => new Set(spots.map((s) => s.thread.id));

/** The pin to bring into view for a thread: the first it has. */
export const spotFor = (spots: PinSpot[], threadId: string): PinSpot | undefined =>
  spots.find((s) => s.thread.id === threadId);
