// Hearing that a page timer ran while its screen is held, so a change it starts that shows only on a held loop's next
// frame still plays: `gsap.to(el, { opacity: 0, onComplete: remove })` from a toast's dismiss timer changes nothing in
// the document and starts no frame of its own, so nothing else would say the page changed (lateFrames.ts).
//
// Timers are never held or delayed. The page's `setTimeout` and `setInterval` are proxies of the browser's own, as
// `requestAnimationFrame` is (frameWrap.ts): the same name, length, flags, errors and `toString`, the browser's ids,
// so `clearTimeout` is left as it is. A function given to one runs as the browser would run it, with the same `this`
// and arguments, in the same order, and what it throws goes on as the browser's; only after it has run is the frame
// hold told. Code given as a string runs as it would, unheard. A timer a loop's own frame sets is the loop's doing,
// and isn't heard. A library that patches timers on top (zone.js) calls through these as it would the browser's.
//
// The inspector's own timers are the browser's, untouched (`OwnTimers`, used through ownTimers.ts), so its polling
// isn't heard as the page's.

import { replace, stand } from './frameWrap.ts';
import { callWith } from './realm.ts';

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
  timerRan(): void;
}

const NAMES = ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] as const;

/** `fn`, run as given, then the hold told it ran unless a loop's frame set it. */
function heardAfter(fn: (...args: unknown[]) => unknown, hearing: Hearing): (...args: unknown[]) => unknown {
  const own = hearing.inLoop;
  return function (this: unknown, ...args: unknown[]) {
    try {
      return callWith(fn, this, args);
    } finally {
      if (!own) hearing.timerRan();
    }
  };
}

/** The page's timers heard, and the browser's own for the inspector; null for a window without them. */
export function wrapTimers(win: TimerWindow, hearing: Hearing): OwnTimers | null {
  const natives = NAMES.map((name) => win[name]);
  if (natives.some((fn) => typeof fn !== 'function')) return null;
  const [setTimer, setRepeat, clearTimer, clearRepeat] = natives as unknown as ((...args: unknown[]) => number)[];
  for (const [name, native] of [
    ['setTimeout', setTimer],
    ['setInterval', setRepeat],
  ] as const) {
    const page = stand(
      win,
      native,
      (args) => typeof args[0] === 'function',
      (args) => {
        args[0] = heardAfter(args[0] as (...a: unknown[]) => unknown, hearing);
        return callWith(native, win, args);
      },
    );
    replace(win, name, page);
  }
  return {
    setTimeout: (...args) => callWith(setTimer, win, args),
    setInterval: (...args) => callWith(setRepeat, win, args),
    clearTimeout: (id) => callWith(clearTimer, win, [id]),
    clearInterval: (id) => callWith(clearRepeat, win, [id]),
  };
}
