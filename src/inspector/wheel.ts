// The wheel in a screen: forwarded to the board to pan or zoom, unless this screen is focused (the person chose it on
// the board) and the gesture began here. The decision is `routeWheel` (src/shared/wheelGesture.ts), shared with the
// board's own cards; this is its half in the page.

import { normalizeWheel, type Wheel } from '../shared/input.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { nestedScroller, pageCanScroll } from '../shared/scroll.ts';
import { routeWheel, WheelLatch } from '../shared/wheelGesture.ts';

type Send = (msg: InspectorMessage) => void;

/** What the board tells a screen about the wheel. */
export interface WheelFocus {
  /** Whether this screen is the one the person chose, so a plain wheel scrolls in it. */
  setFocus: (focused: boolean) => void;
  /** The board is being wheeled: a wheel that comes onto this screen now carries on that gesture. */
  boardWheel: () => void;
  /** The rest of a scroll that began here, with the pointer off the screen now (the board's wheel, as it came). */
  scrollOn: (wheel: Wheel) => void;
}

/** Whether a box under the pointer, or else the page itself, can still scroll the wheel's way. */
function canScrollAt(target: EventTarget | null, w: Wheel): boolean {
  if (nestedScroller(target, w.dx, w.dy)) return true;
  const doc = target instanceof Node ? target.ownerDocument : null;
  return !!doc && pageCanScroll(doc, w.dx, w.dy);
}

/** The box the page's wheel scrolls at `target`: a scroll area under it that can still move, else the page itself. */
function scrollerAt(target: EventTarget | null, w: Wheel): Element | null {
  const nested = nestedScroller(target, w.dx, w.dy);
  if (nested) return nested;
  const doc = target instanceof Node ? target.ownerDocument : null;
  return doc && pageCanScroll(doc, w.dx, w.dy) ? (doc.scrollingElement ?? doc.documentElement) : null;
}

/** How often, at most, a key is told to the board, in ms. */
const KEY_TOLD_MS = 100;

interface PageWheelOptions {
  now?: () => number;
  /** Whether an event came from the person, not the page's own script. */
  trusted?: (e: Event) => boolean;
  /** Told of each real wheel over the page, whoever's it is. */
  turned?: () => void;
}

export class PageWheel implements WheelFocus {
  private latch = new WheelLatch();
  /** The box this screen's current scroll gesture is scrolling, for the board to carry on with (`scrollOn`). */
  private scroller: Element | null = null;
  /** Events left to the page's own handlers first, each to go to the board if none of them used it. */
  private offered = new Set<Event>();
  private readonly now: () => number;
  private readonly trusted: (e: Event) => boolean;
  private readonly turned: () => void;

  constructor(
    private readonly send: Send,
    private focused: boolean,
    options: PageWheelOptions = {},
  ) {
    this.now = options.now ?? (() => performance.now());
    this.trusted = options.trusted ?? ((e) => e.isTrusted);
    this.turned = options.turned ?? (() => {});
  }

  setFocus = (focused: boolean) => {
    this.focused = focused;
  };

  boardWheel = () => {
    this.latch.claim('board', this.now());
  };

  scrollOn = (wheel: Wheel) => {
    const el = this.scroller;
    if (wheel.zoom || !el?.isConnected) return;
    const before = { left: el.scrollLeft, top: el.scrollTop };
    el.scrollBy({ left: wheel.dx, top: wheel.dy, behavior: 'instant' });
    // At its end the scroll has nothing more to say, so the gesture goes as it does there: the board takes it back.
    if (el.scrollLeft === before.left && el.scrollTop === before.top) return;
    this.latch.claim('item', this.now());
    this.keep();
  };

  /** First, before the page's own listeners. */
  capture = (e: WheelEvent) => {
    // A wheel the page made up is the page's own business, never the board's.
    if (!this.trusted(e)) return;
    this.turned();
    const wheel = normalizeWheel(e);
    const now = this.now();
    // A new gesture starts with nothing scrolling: only a wheel that scrolls something names what the board carries on.
    if (this.latch.ongoing(now) === null) this.scroller = null;
    const route = routeWheel({
      zoom: wheel.zoom,
      focused: this.focused,
      ongoing: this.latch.ongoing(now),
      canScroll: () => canScrollAt(e.target, wheel),
    });
    if (route === 'board') {
      // The page never hears a wheel that isn't its own: a preview mustn't change what it shows.
      e.stopImmediatePropagation();
      this.toBoard(e, wheel, now);
      return;
    }
    if (route === 'item') {
      this.followScroller(e, wheel);
      this.latch.claim('item', now);
      this.keep();
      return;
    }
    // Whose it is waits for the page's handlers, so the next wheel is offered the same way until then.
    this.offered.add(e);
    // After the whole dispatch too: a part of the page may stop the wheel before it bubbles up to `bubble`.
    setTimeout(() => this.settle(e));
  };

  /** Last, after the page's own listeners. */
  bubble = (e: WheelEvent) => this.settle(e);

  /** A real press, told to the board: with focus going into the screen, it's a click that chooses it. */
  press = (e: PointerEvent) => {
    if (this.trusted(e)) this.send({ type: 'pressed' });
  };

  /** The newest time a key was told to the board, in ms. */
  private keyedAt = Number.NEGATIVE_INFINITY;

  /** A real key, told to the board as the time only, at most every `KEY_TOLD_MS`: someone is typing in the page. */
  key = (e: KeyboardEvent) => {
    if (!this.trusted(e)) return;
    const now = this.now();
    if (now - this.keyedAt < KEY_TOLD_MS) return;
    this.keyedAt = now;
    this.send({ type: 'keyed' });
  };

  /** Listen on the page's window; returns how to stop. */
  install(win: Window = window): () => void {
    win.addEventListener('wheel', this.capture, { passive: false, capture: true });
    win.addEventListener('wheel', this.bubble, { passive: false });
    win.addEventListener('pointerdown', this.press, { capture: true });
    win.addEventListener('keydown', this.key, { capture: true });
    return () => {
      win.removeEventListener('keydown', this.key, { capture: true });
      win.removeEventListener('wheel', this.capture, { capture: true });
      win.removeEventListener('wheel', this.bubble);
      win.removeEventListener('pointerdown', this.press, { capture: true });
    };
  }

  /** Remember what this wheel scrolls, for the rest of its gesture; at the end of the box the gesture goes on with it. */
  private followScroller(e: WheelEvent, wheel: Wheel): void {
    const found = scrollerAt(e.target, wheel);
    if (found) this.scroller = found;
  }

  /** A wheel nothing could scroll goes to the board, unless the page used it. */
  private settle(e: WheelEvent): void {
    if (!this.offered.delete(e)) return;
    const now = this.now();
    if (e.defaultPrevented) {
      this.latch.claim('item', now);
      this.keep();
    } else this.toBoard(e, normalizeWheel(e), now);
  }

  /**
   * The page kept this wheel: the board hears of each one, to hold still if the pointer drifts off mid-gesture,
   * and to stop holding a quiet spell after the page's last (not after the last it happened to be told of).
   */
  private keep(): void {
    this.send({ type: 'wheel-kept' });
  }

  private toBoard(e: WheelEvent, wheel: Wheel, now: number): void {
    e.preventDefault();
    this.latch.claim('board', now);
    this.send({ type: 'wheel', wheel, x: e.clientX, y: e.clientY });
  }
}
