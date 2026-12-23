// Putting the frame hold (frameHold.ts) in place of the page's `requestAnimationFrame` and `cancelAnimationFrame`,
// before any of the page's own scripts run. What the page sees is as close to the browser's own as is cheap: proxies of
// the browser's own functions, with their names, lengths, property flags and errors, and a `toString` that says native
// code (Chrome leaves the name out of it for a proxy, which a page looking closely could notice). The inspector takes the controls later (frames.ts), with the
// browser's own `requestAnimationFrame`, since its redraw loop mustn't be held with the page's.
//
// A page can undo all of this in its own window, which only costs it its own frames, and gains it nothing: holding or
// releasing itself is all the controls do. What the wrap uses of the window is taken here, when the early script
// loads, and what it uses of the realm in realm.ts, so nothing the page replaces later is ever called.

import { type FrameEvent, FrameHold } from './frameHold.ts';
import { bareHandler, callWith, NativeProxy } from './realm.ts';
import { type OwnTimers, wrapTimers } from './timerWrap.ts';

/** Where the controls wait for the inspector, which takes them away. */
export const FRAMES_KEY = '__canvasFrames';

export interface FrameControl {
  hold(): void;
  release(): void;
  /** Whether any frame the page asked for is being kept. */
  held(): boolean;
  /** How long the page's frames have been running, in ms: since the first the browser delivered; null before one. */
  ranFor?(): number | null;
  /** Told when that changes. */
  onChange(fn: (held: boolean) => void): void;
  /** Told of the page's frames: a chain started outside any frame, and each callback run (`FrameEvent`). */
  onFrame(fn: (event: FrameEvent, source?: object | string) => void): void;
  /** The browser's own `requestAnimationFrame`, never held. */
  frame(cb: FrameRequestCallback): number;
  /** The browser's own timers, which the frame hold doesn't hear (timerWrap.ts); none where the page's aren't heard. */
  timers?: OwnTimers;
}

type FrameWindow = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> &
  Partial<Pick<Window, 'setInterval' | 'clearTimeout' | 'clearInterval' | 'queueMicrotask'>> & {
    reportError?: (e: unknown) => void;
    setTimeout: Window['setTimeout'];
  };

/** Report an error from a page's callback as the browser would have, without stopping what runs after it. */
function reporter(win: FrameWindow): (e: unknown) => void {
  const report = win.reportError;
  if (typeof report === 'function') return (e) => callWith(report, win, [e]);
  const later = win.setTimeout;
  return (e) =>
    callWith(later, win, [
      () => {
        throw e;
      },
    ]);
}

/**
 * The browser's own function, with `act` in place of what it does when called as the page normally calls it: on the
 * window (or with no receiver), with what `wanted` accepts. Anything else goes to the browser's function, which throws
 * its own error (a bad receiver, a callback that isn't a function). A proxy keeps its name, length, flags and
 * `toString` (Chrome gives `function () { [native code] }` for it), with nothing of its own a page could find.
 */
export function stand<F extends (...args: never[]) => unknown>(
  win: object,
  native: F,
  wanted: (args: unknown[]) => boolean,
  act: (args: unknown[]) => unknown,
): F {
  return new NativeProxy(
    native,
    bareHandler<F>({
      apply(target, self, args: unknown[]) {
        const onWindow = self === undefined || self === null || self === win;
        if (!onWindow || !wanted(args)) return callWith(target, self, args);
        return act(args);
      },
    }),
  );
}

/** Put `fn` on `win` in place of `name`, with the flags it had. */
export function replace(win: object, name: string, fn: unknown): void {
  const was = Object.getOwnPropertyDescriptor(win, name) ?? { writable: true, enumerable: true, configurable: true };
  Object.defineProperty(win, name, { ...was, value: fn });
}

/** Hold-able frames on `win`, or null for a window that has none to hold. */
export function wrapFrames(win: FrameWindow): FrameControl | null {
  const request = win.requestAnimationFrame;
  const cancel = win.cancelAnimationFrame;
  if (typeof request !== 'function' || typeof cancel !== 'function') return null;
  const clock = performance;
  const now = clock.now;
  const microtask = win.queueMicrotask;
  const frame = (cb: FrameRequestCallback) => callWith(request, win, [cb]);
  const hold = new FrameHold(
    frame,
    (handle) => callWith(cancel, win, [handle]),
    reporter(win),
    () => callWith(now, clock, []),
    typeof microtask === 'function' ? (fn) => callWith(microtask, win, [fn]) : undefined,
  );
  const pageRequest = stand(
    win,
    request,
    (args) => typeof args[0] === 'function',
    (args) => hold.request(args[0] as FrameRequestCallback),
  );
  const pageCancel = stand(
    win,
    cancel,
    (args) => args.length > 0,
    (args) => hold.cancel(args[0]),
  );
  replace(win, 'requestAnimationFrame', pageRequest);
  replace(win, 'cancelAnimationFrame', pageCancel);
  const timers = wrapTimers(win as Parameters<typeof wrapTimers>[0], hold) ?? undefined;
  return {
    timers,
    hold: () => hold.hold(),
    release: () => hold.release(),
    held: () => hold.held,
    ranFor: () => hold.ranFor(),
    onChange: (fn) => {
      hold.onChange = fn;
    },
    onFrame: (fn) => {
      hold.onFrame = fn;
    },
    frame,
  };
}
