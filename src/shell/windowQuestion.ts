// One question put to a page (screenWatch.ts): its window is made taller than its screen (the ON edge), and later put back
// (the OFF edge). A page that sizes itself to its window moves its content with the first and gives that back with the
// second, by the same amount per pixel. A page that grows by itself doesn't give anything back, and one that doesn't
// care does neither. So the answer needs both edges.

import type { Reading } from './fit.ts';
import { MAX_RATIO, MIN_RATIO } from './stairs.ts';

/** A change this small is rounding. */
export const TOLERANCE = 1;
// How near the content has to come to what a page answering our own moves would show, as a share, and at the least in px.
const EXACT_SHARE = 0.08;
const EXACT_PX = 4;
// How much of what the content moved by has to be given back, per pixel the window went back.
const GIVEN_BACK = 0.5;
/**
 * How much a page's content moves per pixel its window grows, for the content to be taken for the answer, when nothing
 * of the page's answers is known: a screen that follows its page shows no more than this much of what comes meanwhile,
 * and a page that sizes itself to its window by a share of it, or by a multiple, is found when its screen climbs. A screen
 * that is held at the device's height (a page kept as tied) has nothing to hide, so it takes a wider range.
 */
export const FOLLOWED_RANGE: [number, number] = [0.85, 1.2];
export const HELD_RANGE: [number, number] = [MIN_RATIO, MAX_RATIO];

export interface Probe {
  /** The reading the content is compared with, made before the window grew. */
  base: Reading;
  /** How tall the page's window is made, in px. */
  window: number;
  at: number;
  /** How long the page is given to answer, in ms. */
  patience: number;
  /** How much the page grew per pixel its screen was moved, when its own moves were answered; undefined if not known. */
  expect?: number;
  /** The share of the window's growth that the content's growth is taken for the answer at, when that isn't known. */
  range: [number, number];
  /** When the first reading in the taller window came, drawn or not. */
  heardAt?: number;
  /** A reading in the taller window with the content where it was, and when the first came. */
  moved?: Reading;
  movedAt?: number;
  /** The content that moved with the taller window, and when; the window is then put back (the OFF edge). */
  on?: Reading;
  onAt?: number;
  /** How tall the window is once put back: the screen's. */
  offWindow?: number;
  /** The newest reading made in it. */
  back?: Reading;
  /** The window going back is waited for the longest time there is: a question put again for a doubt, or at the cap. */
  patient?: boolean;
  /** The screen's motion was held when it was asked: content that stayed is no evidence that the page isn't tied. */
  heldAsk?: boolean;
  /** The question is put to a screen at the cap with its page beyond it. */
  cap?: boolean;
  /** When a frame was last drawn in it with the content other than before: the page is still answering. */
  offAt?: number;
}

/** How much taller than before the window was made, in px. */
export const grownBy = (p: Probe) => p.window - p.base.viewport;

/**
 * Whether content that changed by this much, in the taller window, is a page's answer to it. When the page's answers to
 * the moves of its own screen are known they say how much, and it is that much, near enough: a page that grows by itself
 * by some other amount is not answering. When they aren't, it is by an amount in the probe's range.
 */
export function answersWindow(p: Probe, height: number): boolean {
  const change = height - p.base.height;
  if (Math.abs(change) <= TOLERANCE) return false;
  const grown = grownBy(p);
  if (p.expect === undefined) return change / grown >= p.range[0] && change / grown <= p.range[1];
  const expected = p.expect * grown;
  return Math.abs(change - expected) <= Math.max(EXACT_PX, EXACT_SHARE * Math.abs(expected));
}

/** Whether the content went most of the way back, for the way the window went back, by `height`. */
export function givenBack(p: Probe, height: number): boolean {
  const { on, offWindow } = p;
  if (!on || offWindow === undefined) return false;
  const per = (on.height - p.base.height) / grownBy(p);
  const dropped = on.height - height;
  return dropped > TOLERANCE && dropped >= GIVEN_BACK * per * (p.window - offWindow);
}
