// The board's half of the wheel (the screens' half is src/inspector/wheel.ts; both decide with routeWheel). A wheel on
// the board's own page pans it, unless it's over a scroll box in something the person chose: the selected card, or
// what they opened (a comment's thread, a text field). A wheel a screen forwards is taken only within what a real
// wheel could give. And the focused screen is told when the board is being wheeled, so a pan that comes onto it
// carries on rather than catching on the page.

import { scrollerWithin } from '../inspector/scroll.ts';
import type { Wheel } from '../shared/input.ts';
import { WheelBudget } from '../shared/wheelBudget.ts';
import { routeWheel, WheelLatch, WheelNotice } from '../shared/wheelGesture.ts';
import { screenPointer } from './framePointer.ts';
import { pointerSpot } from './pointerSpot.ts';

/** Where the shell last saw the pointer (watched from main.tsx). */
export const shellPointer = pointerSpot();

/** What the person chose that can scroll in the board's own page: the selected card, or something they opened (a list of
 * the bar at an element among them). */
const CHOSEN = '.scrolls-itself, textarea, [data-canvas-item].is-selected, .element-bar .token-choices';

/** The chosen thing under the pointer, if any. */
const chosenArea = (target: EventTarget | null): Element | null =>
  target instanceof Element ? target.closest(CHOSEN) : null;

/** Where a wheel on the board's own page goes: pan, the scroll box under it, or nowhere while a screen keeps it. */
type BoardRoute = 'board' | 'item' | 'hold';

export interface BoardWheel {
  /** A wheel on the board's own page. */
  onBoard: (target: EventTarget | null, wheel: Wheel, now: number) => BoardRoute;
  /**
   * A wheel screen `frameId` forwarded, bounded; or null when the board doesn't see the pointer on that screen,
   * when it's more than a real wheel could have given, or when another screen is keeping the gesture.
   */
  fromScreen: (frameId: string, iframe: Element | undefined, wheel: Wheel, now: number) => Wheel | null;
  /** Screen `frameId` kept a wheel to scroll in: the board holds still for the rest of the gesture. */
  kept: (frameId: string, iframe: Element | undefined, now: number) => void;
  /**
   * Carry on a scroll a screen kept after the pointer left it: a wheel the board held still for it (`'hold'`) goes to that
   * screen, bounded like what a screen forwards and as it came: a browser scrolls a scaled screen's page by a wheel's own
   * px, whatever the zoom, so a step made off the screen moves it as one made over it. False when no
   * screen keeps the gesture, or for a zoom.
   */
  forward: (wheel: Wheel, now: number) => boolean;
  /** Who takes what `forward` sends. */
  scrollingWith: (send: (frameId: string, wheel: Wheel) => void) => void;
  /** The board was moved by a wheel: on its own page, or forwarded by screen `from`. */
  moved: (now: number, from?: string) => void;
  /** The screen to tell when the board is being wheeled, and how. */
  focus: (frameId: string | null, tell: (frameId: string) => void) => void;
  /** Screen `frameId` left the board: it keeps no gesture. */
  forget: (frameId: string) => void;
}

/**
 * `pointerOn` says, from the board's own evidence, whether the pointer is on a screen's iframe: what a screen says
 * about the wheel counts only then, so a page can't move the board, or hold it still, with no wheel over it.
 */
export function createBoardWheel(pointerOn: (iframe: Element | undefined) => boolean): BoardWheel {
  const latch = new WheelLatch();
  const budgets = new Map<string, WheelBudget>();
  const notice = new WheelNotice();
  // The screen keeping the gesture in progress, when the latch's `item` is a screen's.
  let keeper: string | null = null;
  let focused: string | null = null;
  let tell: (frameId: string) => void = () => {};
  let scrollWith: (frameId: string, wheel: Wheel) => void = () => {};
  const budget = (frameId: string) => {
    const b = budgets.get(frameId) ?? new WheelBudget();
    budgets.set(frameId, b);
    return b;
  };
  /**
   * Whether a screen other than `from` keeps the gesture. Only its own word keeps it going (`kept`), never wheeling
   * elsewhere, so a hold lasts no longer than the screen still has the wheel.
   */
  const heldBy = (now: number, from?: string) => keeper !== null && keeper !== from && latch.ongoing(now) === 'item';
  return {
    onBoard: (target, wheel, now) => {
      if (!wheel.zoom && heldBy(now)) return 'hold';
      const area = chosenArea(target);
      const route = routeWheel({
        zoom: wheel.zoom,
        focused: !!area,
        ongoing: latch.ongoing(now),
        canScroll: () => !!area && !!scrollerWithin(target, area, wheel.dx, wheel.dy),
      });
      // Nothing of the board's own has a use for a wheel that can't scroll it, so that pans too.
      if (route !== 'item') return 'board';
      latch.claim('item', now);
      keeper = null;
      return 'item';
    },
    fromScreen: (frameId, iframe, wheel, now) => {
      if (!pointerOn(iframe) || (!wheel.zoom && heldBy(now, frameId))) return null;
      return budget(frameId).take(wheel, now);
    },
    kept: (frameId, iframe, now) => {
      // A gesture that began on the board is the board's: no screen can take it.
      if (!pointerOn(iframe) || latch.ongoing(now) === 'board') return;
      latch.claim('item', now);
      keeper = frameId;
    },
    forward: (wheel, now) => {
      if (wheel.zoom || keeper === null || !heldBy(now)) return false;
      const bounded = budget(keeper).take(wheel, now);
      if (!bounded) return false;
      // The screen can't say it keeps the wheel with the pointer off it, so the steps carried on keep the hold alive.
      latch.claim('item', now);
      scrollWith(keeper, { dx: bounded.dx, dy: bounded.dy, zoom: false });
      return true;
    },
    scrollingWith: (send) => {
      scrollWith = send;
    },
    moved: (now, from) => {
      latch.claim('board', now);
      keeper = null;
      if (focused && from !== focused && notice.due(now)) tell(focused);
    },
    focus: (frameId, how) => {
      if (frameId !== focused) notice.reset();
      focused = frameId;
      tell = how;
    },
    forget: (frameId) => {
      budgets.delete(frameId);
      if (keeper === frameId) keeper = null;
    },
  };
}

/** The shell's evidence that the pointer is on a screen: its own events on the iframe, or where it was last seen. */
export const pointerOnScreen = (iframe: Element | undefined): boolean =>
  screenPointer.isOver(iframe) || shellPointer.over(iframe);

/** The one the shell keeps. */
export const boardWheel = createBoardWheel(pointerOnScreen);
