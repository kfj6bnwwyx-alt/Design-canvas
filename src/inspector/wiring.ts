// What both inspectors do around their parts, the full one (index.ts) and the one that only reads (view.ts): the
// redraw loop and motion held while idle, following the frame's resizes and the page's navigation.

import type { InspectorMessage } from '../shared/protocol.ts';
import { FrameLoop } from './frameLoop.ts';
import { pageFrames } from './frames.ts';
import { IdleMotion, pageSettled, redrawThenSync } from './idleMotion.ts';
import { withLeeway } from './lateFrames.ts';
import { leftWindow } from './leftWindow.ts';
import { MotionHold } from './motion.ts';
import { type Drawing, Redraw } from './redraw.ts';

/** How often to check for SPA navigation (polled rather than patching the app's history API). */
const NAV_POLL = 300;
/** Wait for an animated frame resize to settle before re-reporting the selection. */
const RESIZE_SETTLE = 80;
/** Saying again what's held, a moment after the page's load, in case the board's load came after the first time. */
const RETELL_AFTER = 500;
/** How often a held screen looks for motion that started since. */
const MOTION_SWEEP = 1000;

/**
 * The redraw loop, woken by the pointer and by the shell. While a box, pin or
 * working mark is showing it redraws every frame, which keeps them right
 * through scrolling, animations, HMR and our own tweaks; a screen showing none
 * of them does no work per frame.
 *
 * Create it before the parts: the picker stops a click from reaching listeners added after its own.
 */
export function wakeOnPointer() {
  let loop: FrameLoop | null = null;
  let started = false;
  const wake = () => {
    if (started) loop?.wake();
  };
  for (const type of ['pointermove', 'click']) window.addEventListener(type, wake, true);
  // Leaving the page changes whether the screen is in use.
  document.addEventListener('pointerleave', wake);
  window.addEventListener('pointerout', (e) => leftWindow(e) && wake(), true);
  // Focus coming into the page or leaving it changes that too.
  for (const type of ['focus', 'blur']) window.addEventListener(type, wake);
  return {
    follow(tick: () => void, busy: () => boolean): void {
      loop = new FrameLoop(tick, busy);
    },
    /** Once the page has a document to draw in. */
    start(): void {
      started = true;
      wake();
    },
    wake,
  };
}

/**
 * The page's endless motion, and its animation frames where the early script left them to hold, held still while the
 * screen isn't in use and the shell hasn't said to let it run (idleMotion.ts). `report` hears whether anything is held.
 */
export function holdMotionWhenIdle(report: (held: boolean) => void = () => {}) {
  const idle = new IdleMotion(new MotionHold(), withLeeway(pageFrames()), pageSettled, report);
  // The board clears the mark when the screen's frame loads, which may come just after this page said it holds.
  const retell = () => {
    idle.retell();
    setTimeout(idle.retell, RETELL_AFTER);
  };
  if (document.readyState === 'complete') retell();
  else window.addEventListener('load', retell, { once: true });
  return idle;
}

/** What the loop redraws each frame, then whether to hold motion; and now and then, motion that started since. */
export function redrawWhileBusy(
  loop: ReturnType<typeof wakeOnPointer>,
  motion: ReturnType<typeof holdMotionWhenIdle>,
  page: Drawing & { inUse: () => boolean },
): void {
  setInterval(motion.sweep, MOTION_SWEEP);
  const redraw = new Redraw(page, loop.wake);
  loop.follow(() => redrawThenSync(redraw.tick, motion.sync, page.inUse), redraw.busy);
}

/**
 * The frame resizes when the canvas switches device (animated): `step` runs on every step of it, `settled` once it
 * stops, to re-report the selection.
 */
export function followFrameResizes(step: () => void, settled: () => void): void {
  let settle: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('resize', () => {
    step();
    clearTimeout(settle);
    settle = setTimeout(settled, RESIZE_SETTLE);
  });
}

export function reportNavigation(send: (msg: InspectorMessage) => void, onNavigated: () => void = () => {}): void {
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    send({ type: 'navigated', url: location.href, title: document.title });
    onNavigated();
  }, NAV_POLL);
}

/** Run once the document has been parsed. */
export function whenParsed(fn: () => void): void {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}
