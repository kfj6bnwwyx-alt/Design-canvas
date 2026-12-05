// The inspector's timers: put in place of every `setTimeout`, `setInterval`, `clearTimeout` and `clearInterval` in
// its bundles by esbuild's `inject` (scripts/build.mjs, scripts/ensureInspector.ts, server/shellFiles.ts), so they're
// the browser's own, which the frame hold doesn't hear as the page's (timerWrap.ts). Otherwise the inspector's own
// polling would count as the page changing, and let its held loops run. Where the early script left no timers (a
// published board, a site under review) they're the window's. Write timers bare in the inspector, never as
// `window.setTimeout`, which this can't reach (ownTimers.test.ts checks).

import { pageFrames } from './frames.ts';
import type { OwnTimers } from './timerWrap.ts';

const windowTimers: OwnTimers = {
  setTimeout: (handler, timeout, ...args) => globalThis.setTimeout(handler, timeout, ...args),
  setInterval: (handler, timeout, ...args) => globalThis.setInterval(handler, timeout, ...args),
  clearTimeout: (id) => globalThis.clearTimeout(id),
  clearInterval: (id) => globalThis.clearInterval(id),
};

const own = (): OwnTimers => pageFrames()?.timers ?? windowTimers;

function setTimeoutOwn(handler: TimerHandler, timeout?: number, ...args: unknown[]): number {
  return own().setTimeout(handler, timeout, ...args);
}

function setIntervalOwn(handler: TimerHandler, timeout?: number, ...args: unknown[]): number {
  return own().setInterval(handler, timeout, ...args);
}

function clearTimeoutOwn(id?: number): void {
  own().clearTimeout(id);
}

function clearIntervalOwn(id?: number): void {
  own().clearInterval(id);
}

export {
  clearIntervalOwn as clearInterval,
  clearTimeoutOwn as clearTimeout,
  setIntervalOwn as setInterval,
  setTimeoutOwn as setTimeout,
};
