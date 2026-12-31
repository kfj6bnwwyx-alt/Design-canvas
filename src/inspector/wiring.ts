// What both inspectors do around their parts, the full one (index.ts) and the one that only reads (view.ts): the
// redraw loop and motion held while idle, following the frame's resizes and the page's navigation.

import type { InspectorMessage } from '../shared/protocol.ts';
import { FrameLoop } from './frameLoop.ts';
import { pageFrames } from './frames.ts';
import { IdleMotion, pageSettled, redrawThenSync, together } from './idleMotion.ts';
import type { InnerMotion } from './innerMotion.ts';
import { withLeeway } from './lateFrames.ts';
import { leftWindow } from './leftWindow.ts';
import { MotionHold } from './motion.ts';
import { pageTitle } from './privateEchoes.ts';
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
  for (const type of ['pointermove', 'click', 'wheel']) window.addEventListener(type, wake, true);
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
 * With `inner`, the same in the page's own frames.
 */
export function holdMotionWhenIdle(report: (held: boolean) => void = () => {}, inner?: InnerMotion) {
  const frames = withLeeway(pageFrames());
  const css = new MotionHold();
  const idle = new IdleMotion(inner ? together(css, inner) : css, frames, () => pageSettled(frames), report);
  if (inner) {
    inner.onChange = idle.changed;
    whenParsed(() => inner.start(document));
  }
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
    send({ type: 'navigated', url: location.href, title: pageTitle() });
    onNavigated();
  }, NAV_POLL);
}

/**
 * Whether the page's own scripts have had their turn. The inspector's tag is `defer`red, as every module script is,
 * and the deferred scripts run in order once parsing is done: `readyState` is already `interactive` while they do, so
 * the inspector, put first in the head, would find the document "parsed" before a module app (Vite's, Angular's) had
 * drawn anything or put its stylesheets in. Those scripts all run before `DOMContentLoaded`, which the navigation's
 * timing says has begun or not. A page with no timing to ask is taken as ready, as it always was.
 */
export function pageScriptsHaveRun(): boolean {
  if (document.readyState === 'loading') return false;
  if (document.readyState === 'complete') return true;
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return !navigation || navigation.domContentLoadedEventStart > 0;
}

/** Run once the document has been parsed and the scripts that run before `DOMContentLoaded` have. */
export function whenParsed(fn: () => void, scriptsHaveRun: () => boolean = pageScriptsHaveRun): void {
  if (scriptsHaveRun()) fn();
  else document.addEventListener('DOMContentLoaded', fn, { once: true });
}
