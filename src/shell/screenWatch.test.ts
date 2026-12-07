import { describe, expect, it } from 'vitest';
import { clampFrameHeight } from './board.ts';
import { MAX_FOLLOWED_HEIGHT, type Reading } from './fit.ts';
import { type Action, NUDGE, PROBE_MAX, PROBE_WAIT, ScreenWatch } from './screenWatch.ts';

const DEVICE = 844;

/** A page: how tall its content is, given its window and the time. */
type Page = (window: number, at: number, since?: number) => number;

/**
 * A screen and its page as the board sees them: the page is measured when its window or its content changes (as the
 * inspector does, after it has settled), and what the watch asks for is done. `shown` is every height the screen was
 * drawn at, and `nudged` how many times its window was made taller.
 */
class Board {
  readonly watch = new ScreenWatch();
  fit: number | null | undefined;
  now = 0;
  nudged = false;
  free = true;
  inUse = false;
  /** When the page's window last changed, as a page that answers late has to know. */
  private since = 0;
  private lastWindow = DEVICE;
  nudges = 0;
  readonly nudgeTimes: number[] = [];
  readonly shown: number[] = [];
  private told?: Reading;
  constructor(
    private page: Page,
    fit?: number | null,
  ) {
    this.fit = fit;
    this.note();
  }

  get drawn(): number {
    return typeof this.fit === 'number' ? this.fit : DEVICE;
  }

  get window(): number {
    return this.drawn + (this.nudged ? NUDGE : 0);
  }

  private note() {
    if (this.shown[this.shown.length - 1] !== this.drawn) this.shown.push(this.drawn);
  }

  do(actions: Action[]) {
    if (process.env.TRACE && actions.length) console.log(this.now, JSON.stringify(actions), this.fit);
    for (const a of actions) {
      if ('nudge' in a) {
        if (a.nudge) {
          this.nudges++;
          this.nudgeTimes.push(this.now);
        }
        this.nudged = a.nudge;
      } else if ('window' in a) this.fit = null;
      else this.fit = Math.min(clampFrameHeight(a.follow.height), MAX_FOLLOWED_HEIGHT);
    }
    this.note();
  }

  private context() {
    return { now: this.now, fit: this.fit, drawn: this.drawn, free: this.free, inUse: this.inUse };
  }

  /** Time passes by `ms`, the page measured whenever it moved, 200 ms apart. */
  run(ms: number) {
    for (let t = 0; t < ms; t += 200) {
      this.now += 200;
      if (this.window !== this.lastWindow) this.since = this.now;
      this.lastWindow = this.window;
      const reading = { height: this.page(this.window, this.now, this.since), viewport: this.window };
      if (!this.told || this.told.height !== reading.height || this.told.viewport !== reading.viewport) {
        this.told = reading;
        this.do(this.watch.hear(reading, this.context()));
      }
      this.do(this.watch.again(this.context()));
    }
  }

  /** The page was loaded again. */
  reload(page?: Page) {
    this.do(this.watch.reset());
    this.told = undefined;
    if (page) this.page = page;
  }
}

const ordinary =
  (height: number): Page =>
  () =>
    height;
/** A page sized to its window, with `extra` below it. */
const tied =
  (extra: number): Page =>
  (window) =>
    window + extra;

describe('a page that sizes itself to its window', () => {
  it('is held at the device height by its first measurements, without growing', () => {
    const b = new Board(tied(300));
    b.run(6000);
    expect(b.fit).toBeNull();
    // One step of following before it was seen to move with its window, then back.
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 300 + 300);
    expect(b.shown[b.shown.length - 1]).toBe(DEVICE);
    expect(b.nudged).toBe(false);
  });

  it('is held when it answers a window a reading late (a slow machine)', () => {
    // The content of the window before: what a screen sees at 5x.
    let before = DEVICE + 300;
    const lagging: Page = (window) => {
      const now = before;
      before = window + 300;
      return now;
    };
    const b = new Board(lagging);
    b.run(12_000);
    expect(b.fit).toBeNull();
    expect(Math.max(...b.shown)).toBeLessThan(MAX_FOLLOWED_HEIGHT);
  });

  it('is held when it answers by a debounce and a transition', () => {
    const debounced: Page = (window, at) => {
      // The content follows the window 500 ms after it was set.
      const history = debounced as unknown as { w: number; t: number; h: number };
      if (history.w !== window) Object.assign(history, { w: window, t: at });
      if (at - history.t >= 500) history.h = window + 300;
      return history.h ?? DEVICE + 300;
    };
    const b = new Board(debounced);
    b.run(12_000);
    expect(b.fit).toBeNull();
    expect(b.shown[b.shown.length - 1]).toBe(DEVICE);
  });

  it('stays held, and is asked again only after a longer and longer while, as a status line beside it changes', () => {
    const clock: Page = (window, at) => window + 300 + (Math.floor(at / 1000) % 2) * 30;
    const b = new Board(clock);
    b.run(60_000);
    expect(b.fit).toBeNull();
    expect(b.shown.slice(-1)[0]).toBe(DEVICE);
    // Doubling gaps: 2, 4, 8, 16, 32 s. Not a trial a second.
    expect(b.nudges).toBeLessThanOrEqual(7);
  });

  it('is asked once when kept from an earlier visit, and stays held when it still does', () => {
    const b = new Board(tied(300), null);
    b.run(10_000);
    expect(b.nudges).toBe(1);
    expect(b.fit).toBeNull();
  });

  it('is freed when kept from an earlier visit and it has stopped doing so, with no one pressing anything (/h/flip)', () => {
    const b = new Board(ordinary(2500), null);
    b.run(6000);
    expect(b.fit).toBe(2500);
  });

  it('is asked after it is let go, not while it is used, when kept from an earlier visit', () => {
    const b = new Board(tied(300), null);
    b.inUse = true;
    b.run(6000);
    expect(b.nudges).toBe(0);
    b.inUse = false;
    b.run(1500);
    expect(b.nudges).toBe(1);
  });

  it('is asked when kept from an earlier visit and its content changes at a still window', () => {
    // A tied page whose splash gives way to a list of its own: asked when it did, not at the load.
    const b = new Board((window, at) => (at < 3000 ? window + 300 : 2500));
    b.fit = null;
    b.run(10_000);
    expect(b.nudges).toBeGreaterThan(0);
    expect(b.fit).toBe(2500);
  });

  it('is not held by a dialog, a snapshot or a screen held still', () => {
    const b = new Board(tied(300), null);
    b.free = false;
    b.run(4000);
    expect(b.nudges).toBe(0);
  });
});

describe('a page that does not', () => {
  it('is followed, without a flicker, and asked once', () => {
    const b = new Board(ordinary(1639));
    b.run(6000);
    expect(b.fit).toBe(1639);
    expect(b.shown).toEqual([DEVICE, 1639]);
    expect(b.nudges).toBe(1);
    expect(b.nudged).toBe(false);
  });

  it('never shows a height below what it was before when it grows once, as the screen was resized or later', () => {
    // /h/ordacc: 1639, then 400 more at 3 s and back at 8 s.
    const accordion: Page = (_w, at) => 1639 + (at >= 3000 && at < 8000 ? 400 : 0);
    const b = new Board(accordion);
    b.run(14_000);
    expect(b.shown).toEqual([DEVICE, 1639, 2039, 1639]);
  });

  it('is followed in steps five seconds apart, none of them a collapse', () => {
    const steps: Page = (_w, at) => 3000 + Math.floor(at / 5000) * 600;
    const b = new Board(steps);
    b.run(30_000);
    const heights = b.shown;
    expect(heights).toEqual([...heights].sort((x, y) => x - y));
    expect(heights.slice(-1)[0]).toBe(Math.min(3000 + 6 * 600, MAX_FOLLOWED_HEIGHT));
  });

  it('keeps up with a feed appending every second, and with a burst every 50 ms', () => {
    const feed: Page = (_w, at) => 1000 + Math.floor(at / 1000) * 50;
    const burst: Page = (_w, at) => 1000 + Math.min(100, Math.floor(at / 50)) * 5;
    for (const page of [feed, burst]) {
      const b = new Board(page);
      b.run(20_000);
      const heights = b.shown;
      expect(heights).toEqual([...heights].sort((x, y) => x - y));
      expect(b.fit).toBe(page(0, 20_000));
    }
  });

  it('is told apart from one that sizes itself to its window by the window, not by the numbers', () => {
    // 439 over 200, then 765 over 439: ratio 1.36 by chance, as recorded on /h/grow in a board of 20.
    const grow: Page = (_w, at) =>
      at < 400 ? 439 : 765 + Math.floor(Math.min(6000, Math.max(0, at - 800)) / 1000) * 326;
    const b = new Board(grow);
    b.run(20_000);
    expect(b.fit).not.toBeNull();
    expect(b.fit).toBe(grow(0, 20_000));
  });
});

describe('a page that stops following its window', () => {
  it('is followed once it does, and not held for good (/h/splashvh)', () => {
    // A splash of the window's height, then a list of its own.
    const splash: Page = (window, at) => (at < 2500 ? 64 + window : 2564 + (at >= 4000 ? 300 : 0));
    const b = new Board(splash);
    b.run(3000);
    expect(b.fit).toBeNull();
    b.run(12_000);
    expect(b.fit).toBe(2864);
  });

  it('is followed once it does, after a reload too, at once', () => {
    const splash: Page = (window, at) => (at < 2500 ? 64 + window : 2564);
    const b = new Board(splash, null);
    b.run(1000);
    expect(b.fit).toBeNull();
    b.run(8000);
    expect(b.fit).toBe(2564);
    // A reload shows the splash again, and the page is held until it has moved.
    b.reload(splash);
    b.now = 0;
    b.run(6000);
    expect(b.fit).toBe(2564);
  });

  it('is followed when a window-sized page sets a height of its own (/h/winlong)', () => {
    const winlong: Page = (window, at) => (at < 2500 ? window + 300 : 3000);
    const b = new Board(winlong);
    b.run(15_000);
    expect(b.fit).toBe(3000);
  });
});

describe('a page that becomes sized to its window', () => {
  it('ends held at the device height when a long page does (/h/longwin)', () => {
    const longwin: Page = (window, at) => (at < 2500 ? 3000 : window + 300);
    const b = new Board(longwin);
    b.run(20_000);
    expect(b.fit).toBeNull();
    expect(b.shown.slice(-1)[0]).toBe(DEVICE);
    expect(Math.max(...b.shown)).toBeLessThan(MAX_FOLLOWED_HEIGHT);
  });
});

describe('what makes a page worth asking', () => {
  const ctx = (now: number, fit: number | null | undefined, drawn: number, free = true) => ({ now, fit, drawn, free });

  /** Readings of a page that gets 300 px taller after each move of its screen: two stairs, as /h/winclock shows them. */
  const stair = (w: ScreenWatch, held = false) => {
    const c = (now: number, drawn: number) => ({ ...ctx(now, drawn, drawn), held });
    expect(w.hear({ height: 1144, viewport: 844 }, ctx(0, undefined, 844))).toEqual([
      { follow: { height: 1144, viewport: 844 } },
    ]);
    expect(w.hear({ height: 1444, viewport: 1144 }, c(200, 1144))).toEqual([
      { follow: { height: 1444, viewport: 1144 } },
    ]);
    return c;
  };

  it('leaves a page alone when its screen was moved and it grew twice running, and asks it when it has been quiet', () => {
    const w = new ScreenWatch();
    const c = stair(w);
    // Not followed further and not asked yet: a page that grows by itself carries on, and needs no question.
    expect(w.hear({ height: 1744, viewport: 1444 }, c(400, 1444))).toEqual([]);
    // It answered 200 ms after it was moved: given the least a page is, and not a nudge before that.
    expect(w.wake()).toBe(400 + PROBE_WAIT);
    expect(w.again(c(400 + PROBE_WAIT - 1, 1444))).toEqual([]);
    expect(w.again(c(400 + PROBE_WAIT, 1444))).toEqual([{ nudge: true }]);
  });

  it('is given as long again as the page took to answer when it answered late, up to a limit', () => {
    const w = new ScreenWatch();
    w.hear({ height: 1144, viewport: 844 }, ctx(0, undefined, 844));
    w.hear({ height: 1444, viewport: 1144 }, ctx(4000, 1144, 1144));
    expect(w.hear({ height: 1744, viewport: 1444 }, ctx(8000, 1444, 1444))).toEqual([]);
    // 4 s to answer: 6 s of quiet.
    expect(w.wake()).toBe(8000 + 6000);
    const slow = new ScreenWatch();
    slow.hear({ height: 1144, viewport: 844 }, ctx(0, undefined, 844));
    slow.hear({ height: 1444, viewport: 1144 }, ctx(8000, 1144, 1144));
    slow.hear({ height: 1744, viewport: 1444 }, ctx(16_000, 1444, 1444));
    expect(slow.wake()).toBe(16_000 + PROBE_MAX);
  });

  it('follows a page that grew again by itself while it was left alone, at once, and does not ask it', () => {
    const w = new ScreenWatch();
    const c = stair(w);
    expect(w.hear({ height: 1744, viewport: 1444 }, c(400, 1444))).toEqual([]);
    // The window is as it was, and the content moved on a second later by as much again: nothing the window did.
    expect(w.hear({ height: 2044, viewport: 1444 }, c(1500, 1444))).toEqual([
      { follow: { height: 2044, viewport: 1444 } },
    ]);
    expect(w.wake()).toBeUndefined();
  });

  it('takes a growth soon after the first for the same answer, and a change that is no growth for nothing', () => {
    const w = new ScreenWatch();
    const c = stair(w);
    w.hear({ height: 1744, viewport: 1444 }, c(400, 1444));
    expect(w.hear({ height: 1774, viewport: 1444 }, c(1700, 1444))).toEqual([]);
    expect(w.hear({ height: 1744, viewport: 1444 }, c(2700, 1444))).toEqual([]);
    expect(w.again(c(400 + PROBE_WAIT, 1444))).toEqual([{ nudge: true }]);
  });

  it('is not held again before its screen has climbed a good way once it was found to grow by itself', () => {
    // A feed adding a line of 36 px every 5 s, recorded as /feed.
    const feed: Page = (_w, at) => 1000 + Math.floor(at / 5000) * 36;
    const b = new Board(feed);
    b.run(60_000);
    expect(b.nudges).toBeLessThanOrEqual(1);
    expect(b.fit).toBe(feed(0, 60_000));
  });

  it('is never behind its page for longer than the first two of its own steps, then every step is followed at once', () => {
    const grow: Page = (_w, at) => 1000 + Math.floor(at / 5000) * 250;
    const b = new Board(grow);
    let behind = 0;
    const lags: number[] = [];
    for (let t = 0; t < 40_000; t += 200) {
      b.run(200);
      behind = b.drawn < grow(0, b.now) - 1 ? behind + 200 : 0;
      lags.push(behind);
    }
    expect(b.fit).toBe(grow(0, 40_000));
    // Two steps 5 s apart: the first is held for, and the second ends the hold.
    expect(Math.max(...lags)).toBeLessThanOrEqual(10_000 + 400);
    expect(Math.max(...lags.slice(Math.floor(15_000 / 200)))).toBeLessThanOrEqual(400);
  });

  it('does not ask a page that grew once by itself, as recorded on /h/ordacc: 1639, then 2039 a window later', () => {
    const w = new ScreenWatch();
    w.hear({ height: 1639, viewport: 844 }, ctx(0, undefined, 844));
    w.hear({ height: 1639, viewport: 1639 }, ctx(200, 1639, 1639));
    expect(w.hear({ height: 2039, viewport: 1639 }, ctx(3200, 1639, 1639))).toEqual([
      { follow: { height: 2039, viewport: 1639 } },
    ]);
  });

  it('never asks a screen with something open over its page or held still, and tries again when asked to', () => {
    const w = new ScreenWatch();
    w.hear({ height: 900, viewport: 900 }, ctx(0, 900, 900, false));
    expect(w.wake()).toBeDefined();
    expect(w.again(ctx(10_000, 900, 900, false))).toEqual([]);
    expect(w.again(ctx(100_000, 900, 900, true))).toEqual([{ nudge: true }]);
  });

  it('asks a page that is not the size of its screen only when it is', () => {
    const w = new ScreenWatch();
    w.hear({ height: 900, viewport: 844 }, ctx(0, undefined, 844));
    expect(w.wake()).toBeUndefined();
  });

  it('waits longer and longer to ask a page whose answer keeps being the same', () => {
    const clock: Page = (window, at) => window + 300 + (Math.floor(at / 1000) % 2) * 30;
    const b = new Board(clock);
    b.run(30_000);
    const first = b.nudges;
    b.run(30_000);
    expect(b.nudges - first).toBeLessThan(first);
  });
});

describe('a page that can not be asked now', () => {
  it('is not followed further while it seems to follow its window, or it would grow for ever (/h/winpulse, held still)', () => {
    const w = new ScreenWatch();
    const held = (now: number, drawn: number) => ({ now, fit: drawn as number | null, drawn, free: false });
    // Held still by something open over it, a page that gets 665 more for every 665 the window gets.
    expect(w.hear({ height: 1509, viewport: 844 }, held(0, 844))).toEqual([
      { follow: { height: 1509, viewport: 844 } },
    ]);
    expect(w.hear({ height: 2174, viewport: 1509 }, held(200, 1509))).toEqual([
      { follow: { height: 2174, viewport: 1509 } },
    ]);
    expect(w.hear({ height: 2839, viewport: 2174 }, held(400, 2174))).toEqual([]);
    expect(w.hear({ height: 2839, viewport: 2174 }, held(600, 2174))).toEqual([]);
  });

  it('is held, not asked, when held still, and asked only once it has been quiet (/h/winpulse)', () => {
    const w = new ScreenWatch();
    const held = (now: number, drawn: number) => ({ now, fit: drawn as number | null, drawn, free: true, held: true });
    w.hear({ height: 1509, viewport: 844 }, held(0, 844));
    w.hear({ height: 2174, viewport: 1509 }, held(200, 1509));
    expect(w.hear({ height: 2839, viewport: 2174 }, held(400, 2174))).toEqual([]);
    expect(w.again(held(400 + PROBE_WAIT, 2174))).toEqual([{ nudge: true }]);
  });

  it('is asked once it can be, and a page that is quiet again is asked after it has been', () => {
    const b = new Board(ordinary(1200));
    b.free = false;
    b.run(3000);
    expect(b.nudges).toBe(0);
    b.free = true;
    b.run(30_000);
    expect(b.nudges).toBe(1);
  });
});

/** A page sized to its window, `extra` below it, that answers `ms` after the last time its window changed (windeb). */
const debounced = (ms: number, extra = 300): Page => {
  let shown = DEVICE + extra;
  return (window, at, since = 0) => {
    if (at - since >= ms) shown = window + extra;
    return shown;
  };
};

describe('a page that answers a window late', () => {
  for (const ms of [800, 1000, 1500, 2000, 3000]) {
    it(`ends held at the device height, and never climbs far, when it answers after ${ms} ms (/h/windeb?ms=${ms})`, () => {
      const b = new Board(debounced(ms));
      b.run(90_000);
      expect(b.fit).toBeNull();
      // The first moves look like a page growing by itself: two steps of 300 px at most, never the 4000 px cap.
      expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 2 * 300);
    });
  }

  it('is asked again at once, however long it has been left alone, when it climbs after being taken as ordinary', () => {
    // An ordinary page of 800 px for 8 s, asked when it loaded and found not to follow its window; then it turns into
    // one that does, a second and a half late (/h/longwin, but late).
    const late = debounced(1500);
    const b = new Board((window, at, since) => (at < 8000 ? 800 : late(window, at, since)));
    b.run(120_000);
    expect(b.fit).toBeNull();
    expect(Math.max(...b.shown)).toBeLessThan(4000);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 2000);
  });

  it('is not asked, on one late answer, as an ordinary page that grew once (/h/ordacc)', () => {
    const b = new Board((_window, at) => (at < 3000 ? 1639 : 2039));
    b.run(20_000);
    // Asked once when it loaded, as every page that fits its screen is, and not again for growing.
    expect(b.nudges).toBe(1);
    expect(b.fit).toBe(2039);
  });
});

describe('a page that grows by itself in equal steps', () => {
  for (const every of [50, 1000, 5000]) {
    it(`is followed to its content, behind it for no more than the first two steps, when it grows every ${every} ms`, () => {
      const grow: Page = (_w, at) => 1000 + Math.min(80, Math.floor(at / every)) * 250;
      const b = new Board(grow);
      let longest = 0;
      for (let t = 0; t < 120_000; t += 200) {
        b.run(200);
        // The first two steps are held for; after them each is followed within a reading.
        if (t > 2 * every + 12_000)
          longest = Math.max(longest, Math.min(grow(0, b.now), MAX_FOLLOWED_HEIGHT) - b.drawn);
      }
      expect(b.fit).toBe(Math.min(grow(0, 120_000), MAX_FOLLOWED_HEIGHT));
      expect(longest).toBeLessThanOrEqual(250 * Math.ceil(200 / every));
      expect(b.nudges).toBeLessThanOrEqual(2);
    });
  }
});

/**
 * A page sized to its window plus 300 px that, on each change of its window, sets its height after a time of its own and
 * from the window it has then (/h/winvar): every change has a timer, and each timer sets the height from the window as
 * it is when it fires.
 */
const varying = (lo: number, hi: number, seed = 1): Page => {
  let state = seed;
  const random = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  const windows: { at: number; window: number }[] = [];
  const timers: number[] = [];
  return (window, at) => {
    if (windows.length === 0 || windows[windows.length - 1].window !== window) {
      windows.push({ at, window });
      timers.push(at + lo + random() * (hi - lo));
    }
    // The height was last set by the newest timer that has fired, from the window the page had when it did.
    const fired = timers.filter((t) => t <= at).sort((x, y) => x - y);
    const lastFire = fired.length ? fired[fired.length - 1] : undefined;
    if (lastFire === undefined) return DEVICE + 300;
    const when = [...windows].reverse().find((w) => w.at <= lastFire);
    return (when?.window ?? DEVICE) + 300;
  };
};

describe('a page tied to its window that answers late', () => {
  for (const ms of [200, 1200, 3000, 5000]) {
    it(`ends held at the device height, climbing no more than three steps, when it answers after ${ms} ms`, () => {
      const b = new Board(debounced(ms));
      b.run(120_000);
      expect(b.fit).toBeNull();
      expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
      expect(b.shown.slice(-1)[0]).toBe(DEVICE);
    });
  }

  it('ends held at the device height when each move is answered after a time of its own, 200 ms to 3 s', () => {
    for (const seed of (process.env.SEEDS ?? '1,2,3,4,5,6,7,8').split(',').map(Number)) {
      const b = new Board(varying(200, 3000, seed));
      b.run(120_000);
      expect(b.fit, `seed ${seed}`).toBeNull();
      expect(Math.max(...b.shown), `seed ${seed}`).toBeLessThan(MAX_FOLLOWED_HEIGHT);
    }
  });

  it('ends held at the device height when it answers 5 s late and was an ordinary page before', () => {
    const late = debounced(5000);
    const b = new Board((window, at, since) => (at < 6000 ? 1500 : late(window, at, since)));
    b.run(120_000);
    expect(b.fit).toBeNull();
    expect(Math.max(...b.shown)).toBeLessThan(MAX_FOLLOWED_HEIGHT);
  });
});

describe('a page someone is working in', () => {
  it('is not asked while it is, and is asked once it is let go (/h/tiedmenu)', () => {
    // Tied to its window; a menu opens at 4 s and adds 240 px, as a page that closes it on a resize would show.
    const b = new Board((window, at) => window + 300 + (at >= 4000 ? 240 : 0), null);
    b.inUse = true;
    b.run(20_000);
    expect(b.nudges).toBe(0);
    b.inUse = false;
    b.run(10_000);
    expect(b.nudges).toBeGreaterThan(0);
    expect(b.fit).toBeNull();
  });

  it('is never asked while it is, however its screen climbs, and is held meanwhile', () => {
    const b = new Board(debounced(1500));
    b.inUse = true;
    b.run(60_000);
    expect(b.nudges).toBe(0);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
    // Let go, it is asked within a second and a half and found to follow its window.
    b.inUse = false;
    b.run(1500);
    expect(b.nudges).toBe(1);
    b.run(8000);
    expect(b.fit).toBeNull();
  });
});

describe('a page that changed by itself while it was asked', () => {
  it('is never held behind its page for longer than a question takes, however it grew meanwhile (/h/grow)', () => {
    // A block of 326 px a second from the first: its first moves look like a reply to the window by chance, and it is asked.
    const grow: Page = (_w, at) => 439 + 326 * Math.min(6, Math.floor(at / 1000));
    const b = new Board(grow);
    let behindFor = 0;
    let longest = 0;
    for (let t = 0; t < 30_000; t += 200) {
      b.run(200);
      behindFor = b.drawn < grow(0, b.now) - 1 ? behindFor + 200 : 0;
      longest = Math.max(longest, behindFor);
    }
    expect(b.fit).toBe(439 + 326 * 6);
    // The question's wait (1 s, and the page's growing seconds) and a second more, not the 4 s of the gap that followed.
    expect(longest).toBeLessThanOrEqual(2 * PROBE_WAIT + 200);
  });

  it('is asked again once it has been quiet, not at the end of a long gap', () => {
    // A page shrinking a step a second until 7 s, as /h/shrink does.
    const shrink: Page = (_w, at) => Math.max(200, 2100 - 300 * Math.floor(at / 1000));
    const b = new Board(shrink);
    b.run(20_000);
    expect(b.fit).toBe(200);
    // The last question is put 1.2 s after the page stopped changing, long before the gaps would have run out.
    expect(b.nudged).toBe(false);
    const lastNudge = b.nudgeTimes.at(-1) ?? 0;
    expect(lastNudge).toBeLessThan(12_000);
  });
});

describe('a page that has not drawn a frame', () => {
  const ctx = (now: number) => ({ now, fit: 1200 as number | null, drawn: 1200, free: true });

  it('is not taken to stay put by content nothing was drawn for: no verdict until a frame was drawn after the window grew', () => {
    const w = new ScreenWatch();
    w.hear({ height: 1200, viewport: 1200 }, ctx(0));
    expect(w.again(ctx(1300))).toEqual([{ nudge: true }]);
    // The page's window grew and nothing was drawn (out of view, where a resize handler waiting for a frame has not run).
    w.hear({ height: 1200, viewport: 1328, rendered: false }, ctx(1500));
    expect(w.again(ctx(8000))).toEqual([{ nudge: false }]);
    expect(w.asking).toBe(false);
  });

  it('is taken to stay put once a frame has been drawn and it has not moved', () => {
    const w = new ScreenWatch();
    w.hear({ height: 1200, viewport: 1200 }, ctx(0));
    w.again(ctx(1300));
    w.hear({ height: 1200, viewport: 1328, rendered: false }, ctx(1500));
    w.hear({ height: 1200, viewport: 1328, rendered: true }, ctx(1700));
    expect(w.again(ctx(1700 + PROBE_WAIT + 10))).toEqual([
      { nudge: false },
      { follow: { height: 1200, viewport: 1328, rendered: true } },
    ]);
  });
});

describe('a question that gets no answer', () => {
  it('is dropped, the window put back, and asked again later', () => {
    const b = new Board(ordinary(1200));
    b.run(2000);
    expect(b.nudged).toBe(true);
    // A dialog opens before the page answers.
    b.free = false;
    b.do(
      b.watch.hear(
        { height: 1200, viewport: b.window, layer: true },
        { now: b.now, fit: b.fit, drawn: b.drawn, free: false },
      ),
    );
    expect(b.nudged).toBe(false);
    expect(b.watch.asking).toBe(false);
  });

  it('is given up when the taller window is never reported', () => {
    const silent = new ScreenWatch();
    const ctx = { now: 0, fit: 1200 as number | null, drawn: 1200, free: true };
    silent.hear({ height: 1200, viewport: 1200 }, ctx);
    expect(silent.again({ ...ctx, now: 1300 })).toEqual([{ nudge: true }]);
    expect(silent.asking).toBe(true);
    expect(silent.again({ ...ctx, now: 7000 })).toEqual([{ nudge: false }]);
    expect(silent.asking).toBe(false);
    expect(PROBE_WAIT).toBeGreaterThan(0);
  });
});
