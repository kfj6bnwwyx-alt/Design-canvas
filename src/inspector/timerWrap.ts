// Hearing that a page timer ran while its screen is held, so a change it starts that shows only on a held loop's next
// frame still plays: `gsap.to(el, { opacity: 0, onComplete: remove })` from a toast's dismiss timer changes nothing in
// the document and starts no frame of its own, so nothing else would say the page changed (lateFrames.ts).
//
// Only `setTimeout`: a `setInterval` tick is what a page does every so often, never news by itself (what its callback
// changes in the document is heard as any change is). And each timer is told with its key (timerKeys.ts), the same for
// every round of a poll however it's written, so one that comes at a steady period is taken as routine (routine.ts).
//
// Timers are never held or delayed. The page's `setTimeout` is a proxy of the browser's own, as
// `requestAnimationFrame` is (frameWrap.ts): the same name, length, flags, errors and `toString`, the browser's ids,
// so `clearTimeout` is left as it is. A function given to one runs as the browser would run it, with the same `this`
// and arguments, in the same order, and what it throws goes on as the browser's; only after it has run is the frame
// hold told. Code given as a string runs as it would, unheard. A timer a loop's own frame sets is the loop's doing,
// and isn't heard. A library that patches timers on top (zone.js) calls through these as it would the browser's.
//
// The inspector's own timers are the browser's, untouched (`OwnTimers`, used through ownTimers.ts), so its polling
// isn't heard as the page's.
//
// A short timer set from a frame is also run as part of that frame's chain, so a loop slowed by a timer
// (`setTimeout(() => requestAnimationFrame(step))`) is one loop to the frame hold (`FrameHold.carried`).

import { replace, stand } from './frameWrap.ts';
import { callWith } from './realm.ts';
import { TimerKeys } from './timerKeys.ts';

/** The browser's own timers, for the inspector. */
export interface OwnTimers {
  setTimeout(handler: TimerHandler, timeout?: number, ...args: unknown[]): number;
  setInterval(handler: TimerHandler, timeout?: number, ...args: unknown[]): number;
  clearTimeout(id: number | undefined): void;
  clearInterval(id: number | undefined): void;
}

type TimerWindow = Pick<Window, 'setTimeout' | 'setInterval' | 'clearTimeout' | 'clearInterval'>;

interface Hearing {
  /** Whether a loop's frame is running now. */
  readonly inLoop: boolean;
  /** `key`: which timer it was, the same for each round of a poll (timerKeys.ts). */
  timerRan(key: string): void;
  /** What to run for a timer set now: `fn`, or `fn` as part of the chain whose frame is setting it. */
  carried(fn: Callback, delay: unknown): Callback;
}

const NAMES = ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] as const;

type Callback = (...args: unknown[]) => unknown;

/** `fn`, run as given, then the hold told it ran; as it was set, from a loop's frame or not. */
function heardAfter(fn: Callback, delay: unknown, hearing: Hearing, keys: TimerKeys): Callback {
  if (hearing.inLoop) return fn;
  const key = keys.keyOf(fn, delay);
  return function (this: unknown, ...args: unknown[]) {
    try {
      return callWith(fn, this, args);
    } finally {
      hearing.timerRan(key);
    }
  };
}

/** The page's timers heard, and the browser's own for the inspector; null for a window without them. */
export function wrapTimers(win: TimerWindow, hearing: Hearing): OwnTimers | null {
  const natives = NAMES.map((name) => win[name]);
  if (natives.some((fn) => typeof fn !== 'function')) return null;
  const [setTimer, setRepeat, clearTimer, clearRepeat] = natives as unknown as ((...args: unknown[]) => number)[];
  const keys = new TimerKeys();
  const page = stand(
    win,
    setTimer,
    (args) => typeof args[0] === 'function',
    (args) => {
      const heard = heardAfter(args[0] as Callback, args[1], hearing, keys);
      args[0] = hearing.carried(heard, args[1]);
      return callWith(setTimer, win, args);
    },
  );
  replace(win, 'setTimeout', page);
  return {
    setTimeout: (...args) => callWith(setTimer, win, args),
    setInterval: (...args) => callWith(setRepeat, win, args),
    clearTimeout: (id) => callWith(clearTimer, win, [id]),
    clearInterval: (id) => callWith(clearRepeat, win, [id]),
  };
}
