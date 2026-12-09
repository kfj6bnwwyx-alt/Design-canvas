// A screen's page can post anything its inspector can, so a menu a screen asks for is held to more than one the
// shell opens itself: it never opens over a field being typed in, it opens at most once a second (nothing about the
// last one lets the next open sooner), and its rows take no click until it's been on screen a moment, so a
// double-click can't land on what a page put under the pointer. It takes no focus and no keys until the person clicks
// it after that moment: the page chose where it opens and may know where the pointer rests, so a pointer that merely
// moves over it, perhaps while they type in the page, never takes it up. The pointer picks a row (to look at, not to
// take keys) only once the shell has seen it outside the menu since it opened, so a tremor under a resting pointer
// doesn't either. A dangerous row (Delete, Discard variant, Remove card) takes even a click only once the pointer
// has come in from outside, the person has clicked elsewhere in the menu first, or the pointer has travelled over the
// menu since it opened (as it does from a real right-click down to Delete): the page can open its menu with such a
// row right where it knows the pointer is, and ask them to click there over and over. Clicks from a pointer resting
// there never count, however many.

import { isTyping } from '../shared/input.ts';

/** Ms a menu a screen opened is on screen before a click on it counts. */
export const ARMS_AFTER = 300;
const BETWEEN_OPENS = 1000;

/** What shows the person has made the menu theirs, so a click on a dangerous row in it counts. */
export interface DangerShown {
  /** The shell saw the pointer outside the menu since it opened. */
  beenOutside: boolean;
  /** They clicked elsewhere in it, not on a dangerous row. */
  clickedSafe: boolean;
  /** Their pointer has travelled over it (`travel`). */
  travelled: boolean;
}

/** How far, in px, the pointer must get from where it was first seen over the menu to have travelled. */
export const TRAVEL = 24;

/**
 * How far the pointer has got over the menu: the straight distance from the first place it was seen, not the length of
 * its path. A tremor of a few px, however long it goes on, stays near where it started, where a path length (even with
 * each step capped) would add up. Once far, it stays far: coming back to the start is still having moved.
 */
export function travel() {
  let start: { x: number; y: number } | null = null;
  let far = false;
  return {
    move: (x: number, y: number) => {
      if (!start) start = { x, y };
      else if (Math.hypot(x - start.x, y - start.y) >= TRAVEL) far = true;
    },
    far: () => far,
  };
}

export interface ScreenMenuGate {
  /** Whether to open one now, with this element of the shell's focused; counts it as opened when so. */
  mayOpen: (focused: Element | null) => boolean;
  /** Whether a menu opened at `openedAt` takes a click yet. */
  armed: (openedAt: number) => boolean;
  /** Whether this click on a menu opened at `openedAt` is the person taking it up: it then takes focus and keys. */
  takesUp: (openedAt: number, isTrusted: boolean) => boolean;
  /** Whether this click on a dangerous row counts: after the moment, and once the person has shown it's theirs. */
  takesDanger: (openedAt: number, isTrusted: boolean, shown: DangerShown) => boolean;
  /** Whether this pointer move over a row picks it, the pointer having `beenOutside` the menu since it opened. */
  pointsAt: (openedAt: number, isTrusted: boolean, beenOutside: boolean) => boolean;
}

export function screenMenuGate(now: () => number = () => Date.now()): ScreenMenuGate {
  let last = -Infinity;
  return {
    mayOpen: (focused) => {
      if (isTyping(focused) || now() - last < BETWEEN_OPENS) return false;
      last = now();
      return true;
    },
    armed: (openedAt) => now() - openedAt >= ARMS_AFTER,
    takesUp: (openedAt, isTrusted) => isTrusted && now() - openedAt >= ARMS_AFTER,
    takesDanger: (openedAt, isTrusted, { beenOutside, clickedSafe, travelled }) =>
      isTrusted && (beenOutside || clickedSafe || travelled) && now() - openedAt >= ARMS_AFTER,
    pointsAt: (openedAt, isTrusted, beenOutside) => isTrusted && beenOutside && now() - openedAt >= ARMS_AFTER,
  };
}

type Box = { left: number; top: number; right: number; bottom: number };

/** Whether a point is outside every one of a menu's boxes (it and its open submenu). */
export const outsideAll = (p: { x: number; y: number }, boxes: Box[]): boolean =>
  boxes.every((b) => p.x < b.left || p.x > b.right || p.y < b.top || p.y > b.bottom);

/** The one every screen's menus go through. */
export const screenMenus = screenMenuGate();
