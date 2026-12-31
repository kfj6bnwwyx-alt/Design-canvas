// Pins on screens whose inspector is linked follow the page: an element's pin sits on the element as the page scrolls
// and lays out (its inspector reports the box, `pin-rects`), and a spot on the screen goes wherever the screen shows its
// page. Every other screen keeps the pins worked out when the board was published.

import type { FrameModel } from '../model/board.ts';
import type { PinRects } from '../model/lineEnds.ts';
import { type PublishedBoard, screenSize } from '../model/publishedBoard.ts';
import type { Offset, Thread } from '../shared/comment.ts';
import { samePage } from '../shared/paths.ts';
import type { PinRef, Rect } from '../shared/protocol.ts';
import { type PinSpot, pinSpots, spotFor } from './pinSpots.ts';

/** The pins a linked screen's inspector should follow: element threads on the page it shows. Resolved ones too, as the
 * board shows those, dimmed. */
export const pinsToFollow = (threads: Thread[], page: string): PinRef[] =>
  threads.flatMap((t) =>
    t.anchor.kind === 'element' && samePage(t.anchor.page, page)
      ? [{ id: t.id, selector: t.anchor.selector, text: t.anchor.text, html: t.anchor.html }]
      : [],
  );

/** A point `offset` of the way across and down a box. */
const at = (box: Rect, o: Offset) => ({ x: box.x + o.x * box.width, y: box.y + o.y * box.height });

/** One linked screen's pins, in world px: those that land on it. */
function screenPins(
  frame: FrameModel,
  page: string,
  threads: Thread[],
  numbers: Map<string, number>,
  rects: PinRects[string] | undefined,
): { spots: PinSpot[]; found: string[] } {
  const size = screenSize(frame);
  const spots: PinSpot[] = [];
  const found: string[] = [];
  for (const thread of threads) {
    const a = thread.anchor;
    if (!('offset' in a) || !samePage(a.page, page)) continue;
    const r = a.kind === 'element' ? rects?.[thread.id] : { rect: { x: 0, y: 0, ...size }, moved: false };
    if (!r) continue;
    found.push(thread.id);
    const p = at(r.rect, a.offset);
    // An element scrolled out of its screen has no pin there, but is still found.
    if (p.x < 0 || p.y < 0 || p.x > size.width || p.y > size.height) continue;
    const number = numbers.get(thread.id) ?? 0;
    spots.push({ thread, number, screen: frame.id, x: frame.x + p.x, y: frame.y + p.y, moved: r.moved });
  }
  return { spots, found };
}

export interface FollowedPins {
  spots: PinSpot[];
  /** Threads with a pin somewhere, or an element found on a screen even while it's scrolled out of view. */
  placed: Set<string>;
}

/**
 * Every pin on the board: published ones on screens without a linked inspector and on the canvas, and followed ones on
 * screens with one. `pages` holds each linked screen's page as the canvas names it.
 */
export function followedPins(
  board: PublishedBoard,
  numbers: Map<string, number>,
  pages: Record<string, string>,
  rects: PinRects,
): FollowedPins {
  const spots = pinSpots(board).filter((s) => s.screen === null || !Object.hasOwn(pages, s.screen));
  const placed = new Set(spots.map((s) => s.thread.id));
  for (const frame of board.board.frames) {
    const page = pages[frame.id];
    if (page === undefined) continue;
    const mine = screenPins(frame, page, board.threads, numbers, rects[frame.id]);
    spots.push(...mine.spots);
    for (const id of mine.found) placed.add(id);
  }
  return { spots, placed };
}

/**
 * The screen a thread is on: where its pin is, else where its element was found though scrolled out of sight. Null for
 * one on the canvas, on a document, or not placed.
 */
export function screenOfThread(
  board: PublishedBoard,
  numbers: Map<string, number>,
  pages: Record<string, string>,
  rects: PinRects,
  thread: string,
): string | null {
  const spot = spotFor(followedPins(board, numbers, pages, rects).spots, thread);
  if (spot) return spot.screen;
  return Object.keys(pages).find((screen) => rects[screen]?.[thread]) ?? null;
}
