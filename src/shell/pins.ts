// Where comment pins go on the board (docs/plan-comments.md "Pins"), in world
// px. An element thread shows on every screen showing its page whose
// inspector found the element; a screen thread on every screen showing its
// page; a canvas thread at its own spot.

import type { CommentAnchor, Offset, Thread } from '../shared/comment.ts';
import { docPinSpot } from '../shared/docPins.ts';
import { samePage } from '../shared/paths.ts';
import type { ElementSnapshot, PinRect, PinRef } from '../shared/protocol.ts';
import { type Doc, type FrameModel, sizeOf } from './board.ts';
import type { Size } from './camera.ts';

export interface PinSpot {
  thread: Thread;
  /** The screen it's drawn on; null for a canvas spot. */
  frameId: string | null;
  x: number;
  y: number;
  /** Its element was found by a fallback (its selector no longer finds it), so it may be the wrong one. */
  moved: boolean;
}

export interface PlacedPins {
  spots: PinSpot[];
  /** Threads whose element no screen showing their page can find. */
  detached: Set<string>;
}

/** Per screen, per thread: where its element is, or null when that screen can't find it. */
export type PinRects = Record<string, Record<string, PinRect | null>>;

/**
 * The pins a screen's inspector should follow: element threads on its page.
 * Resolved threads aren't drawn, so they aren't followed, except the open one.
 */
export function pinRefsFor(threads: Thread[], frame: FrameModel, openId: string | null = null): PinRef[] {
  return threads.flatMap((t) =>
    t.anchor.kind === 'element' && samePage(t.anchor.page, frame.path) && (!t.resolved || t.id === openId)
      ? [{ id: t.id, selector: t.anchor.selector, text: t.anchor.text, html: t.anchor.html }]
      : [],
  );
}

/** A point `offset` of the way across and down a box. */
const at = (box: { x: number; y: number; width: number; height: number }, o: Offset) => ({
  x: box.x + o.x * box.width,
  y: box.y + o.y * box.height,
});

/** 0–1 of the way across a box, clamped: where a click landed in it. */
export function offsetIn(box: { x: number; y: number; width: number; height: number }, x: number, y: number): Offset {
  const f = (v: number, start: number, size: number) =>
    size > 0 ? Math.round(Math.min(1, Math.max(0, (v - start) / size)) * 1000) / 1000 : 0.5;
  return { x: f(x, box.x, box.width), y: f(y, box.y, box.height) };
}

/** What a click with the Comment tool at `x`/`y` in a screen pins to: the element under it, or the screen itself. */
export function clickedAnchor(
  frame: FrameModel,
  size: Size,
  x: number,
  y: number,
  element: ElementSnapshot | null,
): CommentAnchor {
  if (!element) return { kind: 'screen', page: frame.path, offset: offsetIn({ x: 0, y: 0, ...size }, x, y) };
  const { page, selector, text, html, rect } = element;
  return { kind: 'element', page, selector, text, html, offset: offsetIn(rect, x, y) };
}

/** Which of a thread's pins to bring into view: the one on the active screen, if it's there. */
export const spotToShow = (
  spots: PinSpot[],
  threadId: string,
  activeFrame: string | undefined,
): PinSpot | undefined => {
  const mine = spots.filter((s) => s.thread.id === threadId);
  return mine.find((s) => s.frameId === activeFrame) ?? mine[0];
};

/** A pin on a screen, wherever that screen shows the thread's page. */
const screenSpots = (thread: Thread, offset: Offset, showing: FrameModel[], sizes: Record<string, Size>): PinSpot[] =>
  showing.map((f) => ({
    thread,
    frameId: f.id,
    ...at({ x: f.x, y: f.y, ...sizeOf(f, sizes) }, offset),
    moved: false,
  }));

/** A pin on each card of a document: none when no card shows it. */
const docSpots = (
  thread: Thread,
  slug: string,
  nth: number,
  docs: Pick<Doc, 'slug' | 'x' | 'y' | 'width'>[],
): PinSpot[] =>
  docs.filter((d) => d.slug === slug).map((d) => ({ thread, frameId: null, ...docPinSpot(d, nth), moved: false }));

/** A pin on an element, where it's in view. `detached` when every screen that reported on it couldn't find it. */
function elementSpots(
  thread: Thread,
  offset: Offset,
  showing: FrameModel[],
  sizes: Record<string, Size>,
  rects: PinRects,
): { spots: PinSpot[]; detached: boolean } {
  const spots: PinSpot[] = [];
  const reports = showing.flatMap((f) => {
    const r = rects[f.id]?.[thread.id];
    return r === undefined ? [] : [{ f, r }];
  });
  for (const { f, r } of reports) {
    if (!r) continue;
    const p = at(r.rect, offset);
    const size = sizeOf(f, sizes);
    if (p.x < 0 || p.y < 0 || p.x > size.width || p.y > size.height) continue;
    spots.push({ thread, frameId: f.id, x: f.x + p.x, y: f.y + p.y, moved: r.moved });
  }
  return { spots, detached: reports.length > 0 && reports.every(({ r }) => !r) };
}

/**
 * Every pin's spot on the board, and the threads whose element no screen
 * showing their page can find (detached). Pins whose element has scrolled
 * out of its screen aren't drawn, but aren't detached either.
 */
export function placePins(
  threads: Thread[],
  frames: FrameModel[],
  sizes: Record<string, Size>,
  connected: Record<string, boolean>,
  rects: PinRects,
  docs: Pick<Doc, 'slug' | 'x' | 'y' | 'width'>[] = [],
): PlacedPins {
  const spots: PinSpot[] = [];
  const detached = new Set<string>();
  const onDoc = new Map<string, number>();
  for (const thread of threads) {
    const a: CommentAnchor = thread.anchor;
    if (a.kind === 'canvas') {
      spots.push({ thread, frameId: null, x: a.x, y: a.y, moved: false });
      continue;
    }
    if (a.kind === 'doc') {
      const nth = onDoc.get(a.slug) ?? 0;
      onDoc.set(a.slug, nth + 1);
      spots.push(...docSpots(thread, a.slug, nth, docs));
      continue;
    }
    const showing = frames.filter((f) => connected[f.id] && samePage(f.path, a.page));
    if (a.kind === 'screen') {
      spots.push(...screenSpots(thread, a.offset, showing, sizes));
      continue;
    }
    const placed = elementSpots(thread, a.offset, showing, sizes, rects);
    spots.push(...placed.spots);
    if (placed.detached) detached.add(thread.id);
  }
  return { spots, detached };
}

/**
 * Pin boxes as screens report them: every frame while a page scrolls, so they
 * live outside React state. Only the pins layer follows the boxes; the rest of
 * the shell follows `statusOf`, which changes only when a pin is found or lost.
 * Listeners hear at most once per animation frame.
 */
export class PinRectStore {
  private rects: PinRects = {};
  private readonly listeners = new Set<() => void>();
  private pending = 0;

  get = (): PinRects => this.rects;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** A screen's latest boxes; null forgets the screen (it reloaded, or went). */
  set(frameId: string, rects: Record<string, PinRect | null> | null): void {
    const { [frameId]: _, ...rest } = this.rects;
    this.rects = rects ? { ...rest, [frameId]: rects } : rest;
    this.pending ||= requestAnimationFrame(() => {
      this.pending = 0;
      for (const l of this.listeners) l();
    });
  }
}

/** Which pins each screen found, moved or lost, without where: steady while pages scroll. */
export function statusOf(rects: PinRects): string {
  return Object.entries(rects)
    .map(([f, r]) =>
      Object.entries(r)
        .map(([t, v]) => `${f}/${t}:${v === null ? 'x' : v.moved ? 'm' : 'f'}`)
        .join(','),
    )
    .join(';');
}

const CARD_GAP = 8;
const PIN_SIZE = 26;

/**
 * Where a comment's card goes beside its pin (`pin` is the spot the pin points
 * at, its bottom-left corner): to the right, top-aligned with the pin, or to the
 * left when that runs off the area, and always kept inside it.
 */
export function placeCard(pin: { left: number; top: number }, card: Size, area: Size): { left: number; top: number } {
  const right = pin.left + PIN_SIZE + CARD_GAP;
  const left = right + card.width + CARD_GAP > area.width ? pin.left - card.width - CARD_GAP : right;
  const inside = (at: number, size: number, room: number) => Math.max(CARD_GAP, Math.min(at, room - size - CARD_GAP));
  return { left: inside(left, card.width, area.width), top: inside(pin.top - PIN_SIZE, card.height, area.height) };
}
