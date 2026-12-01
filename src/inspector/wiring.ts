// What both inspectors do around their parts, the full one (index.ts) and the one that only reads (view.ts): the
// redraw loop and motion held while idle, following the frame's resizes and the page's navigation.

import type { InspectorMessage } from '../shared/protocol.ts';
import { FrameLoop } from './frameLoop.ts';
import { MotionHold } from './motion.ts';

/** How often to check for SPA navigation (polled rather than patching the app's history API). */
const NAV_POLL = 300;
/** Wait for an animated frame resize to settle before re-reporting the selection. */
const RESIZE_SETTLE = 80;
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

/** The page's endless motion, held still while the screen isn't in use and the shell hasn't said to let it run. */
export function holdMotionWhenIdle() {
  const motion = new MotionHold();
  let allowed = true;
  let holding = false;
  return {
    allow(hold: boolean): void {
      allowed = hold;
    },
    /** Per animation frame while the loop runs: act only when the answer changes. */
    sync(inUse: boolean): void {
      const hold = allowed && !inUse;
      if (hold === holding) return;
      holding = hold;
      if (hold) motion.hold();
      else motion.release();
    },
    /** Now and then: hold motion that started since. */
    sweep(): void {
      if (holding) motion.hold();
    },
  };
}

/** What the loop redraws each frame, then whether to hold motion; and now and then, motion that started since. */
export function redrawWhileBusy(
  loop: ReturnType<typeof wakeOnPointer>,
  motion: ReturnType<typeof holdMotionWhenIdle>,
  page: { draw: () => void; busy: () => boolean; inUse: () => boolean },
): void {
  setInterval(motion.sweep, MOTION_SWEEP);
  loop.follow(() => {
    page.draw();
    motion.sync(page.inUse());
  }, page.busy);
}

/**
 * The frame resizes when the canvas switches device (animated): `step` runs on every step of it, `settled` once it
 * stops, to re-report the selection.
 */
export function followFrameResizes(step: () => void, settled: () => void): void {
  let settle = 0;
  window.addEventListener('resize', () => {
    step();
    clearTimeout(settle);
    settle = window.setTimeout(settled, RESIZE_SETTLE);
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
