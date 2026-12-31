import { describe, expect, it } from 'vitest';
import { clampFrameHeight } from '../model/board.ts';
import { MAX_FOLLOWED_HEIGHT, type Reading } from '../model/fit.ts';
import { type Action, NUDGE, NUDGE_RETRY, PROBE_MAX, PROBE_WAIT, ScreenWatch } from './screenWatch.ts';

const DEVICE = 844;

/** A page: how tall its content is, given its window and the time. */
type Page = (window: number, at: number, since?: number) => number;

/**
 * A screen and its page as the board sees them: the page is measured when its window or its content changes (as the
 * inspector does, after it has settled), and what the watch asks for is done. `shown` is every height the screen was
 * drawn at, and `nudges` how many times its window was made taller.
 */
class Board {
  readonly watch = new ScreenWatch();
  fit: number | null | undefined;
  now = 0;
  /** Whether the page's window is made taller than the screen. */
  asked = false;
  free = true;
  held = false;
  inUse = false;
  /** Out of view: its page draws no frame, and says so. */
  unseen = false;
  /** When someone last pressed in the screen. */
  inputAt?: number;
  /** How late, in ms, the readings come once the window went back to the screen's height. */
  offLag = 0;
  private holdUntil = 0;
  /** When the page's window last changed, as a page that answers late has to know. */
  private since = 0;
  private lastWindow = DEVICE;
  nudges = 0;
  readonly nudgeTimes: number[] = [];
  readonly shown: number[] = [];
  /** Every height the screen was drawn at, and when. */
  readonly timeline: { at: number; height: number }[] = [];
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

  /** How much taller than the screen the page's window is made while it is asked. */
  private nudgeBy = NUDGE;
  /** How tall a window each question made. */
  readonly nudgeSizes: number[] = [];

  get window(): number {
    return this.drawn + (this.asked ? this.nudgeBy : 0);
  }

  get nudged(): boolean {
    return this.asked;
  }

  private note() {
    if (this.shown[this.shown.length - 1] !== this.drawn) {
      this.shown.push(this.drawn);
      this.timeline.push({ at: this.now, height: this.drawn });
    }
  }

  do(actions: Action[]) {
    if (process.env.TRACE && actions.length)
      process.stderr.write(`${this.now} ${JSON.stringify(actions)} fit=${this.fit}\n`);
    for (const a of actions) {
      if ('nudge' in a) {
        if (a.nudge) {
          this.nudges++;
          this.nudgeTimes.push(this.now);
        }
        this.asked = a.nudge;
        if (a.nudge) {
          this.nudgeBy = a.by ?? NUDGE;
          this.nudgeSizes.push(this.nudgeBy);
        }
      } else if ('window' in a) this.fit = null;
      else this.fit = Math.min(clampFrameHeight(a.follow.height), MAX_FOLLOWED_HEIGHT);
    }
    this.note();
  }

  /** Someone presses in the screen. */
  press() {
    this.inputAt = this.now;
  }

  private context() {
    return {
      now: this.now,
      fit: this.fit,
      drawn: this.drawn,
      free: this.free,
      held: this.held,
      inUse: this.inUse,
      inputAt: this.inputAt,
    };
  }

  /** Time passes by `ms`, the page measured whenever it moved, 200 ms apart. */
  run(ms: number, each?: () => void) {
    for (let t = 0; t < ms; t += 200) {
      this.now += 200;
      if (this.window !== this.lastWindow) this.since = this.now;
      if (this.window < this.lastWindow) this.holdUntil = this.now + this.offLag;
      this.lastWindow = this.window;
      if (this.now < this.holdUntil) {
        this.do(this.watch.again(this.context()));
        each?.();
        continue;
      }
      const reading: Reading = { height: this.page(this.window, this.now, this.since), viewport: this.window };
      if (this.unseen) reading.rendered = false;
      const told = this.told;
      const news = !told || told.height !== reading.height || told.viewport !== reading.viewport;
      if (news || told.rendered !== reading.rendered) {
        this.told = reading;
        this.do(this.watch.hear(reading, this.context()));
      }
      this.do(this.watch.again(this.context()));
      each?.();
    }
  }

  /** The longest, in ms, the screen stood below what its page was (never more than the screen can follow). */
  behindFor(ms: number, from = 0): number {
    let behind = 0;
    let longest = 0;
    this.run(ms, () => {
      const want = Math.min(this.page(this.window, this.now, this.since), MAX_FOLLOWED_HEIGHT);
      behind = this.now >= from && this.drawn < want - 1 ? behind + 200 : 0;
      longest = Math.max(longest, behind);
    });
    return longest;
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
/** A page sized to its window, `extra` below it, that answers `ms` after the last time its window changed (windeb). */
const debounced = (ms: number, extra = 300): Page => {
  let shown = DEVICE + extra;
  return (window, at, since = 0) => {
    if (at - since >= ms) shown = window + extra;
    return shown;
  };
};
/** An ordinary page that is `from` px tall until `at`, then `to`. */
const jumps =
  (from: number, to: number, at: number): Page =>
  (_w, now) =>
    now < at ? from : to;
/** An ordinary page that grows by `px` every `every` ms from `start`, `n` times. */
const grows =
  (px: number, every: number, n: number, start = 1000, base = 1000): Page =>
  (_w, now) =>
    base + px * Math.min(n, Math.max(0, Math.floor((now - start) / every) + 1));

describe('a page that sizes itself to its window', () => {
  it('is held at the device height, climbing no more than three of its steps first', () => {
    const b = new Board(tied(300));
    b.run(8000);
    expect(b.fit).toBeNull();
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
    expect(b.shown.at(-1)).toBe(DEVICE);
    expect(b.nudged).toBe(false);
  });

  it('is held when it answers a window a reading late (a slow machine)', () => {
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

  it('is held when it sizes itself to twice its window, or to half of it and a block', () => {
    for (const page of [(w: number) => 2 * w, (w: number) => Math.round(w * 0.5 + 600)] as Page[]) {
      const b = new Board(page);
      b.run(20_000);
      expect(b.fit).toBeNull();
      expect(Math.max(...b.shown)).toBeLessThan(DEVICE + 3 * 1700);
    }
  });

  it('stays held, and is asked again only after a longer and longer while, as a status line beside it changes', () => {
    const clock: Page = (window, at) => window + 300 + (Math.floor(at / 1000) % 2) * 30;
    const b = new Board(clock);
    b.run(60_000);
    expect(b.fit).toBeNull();
    expect(b.shown.slice(-1)[0]).toBe(DEVICE);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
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

  it('is not asked with a dialog or a snapshot over it', () => {
    const b = new Board(tied(300), null);
    b.free = false;
    b.run(4000);
    expect(b.nudges).toBe(0);
  });
});

describe('a page whose frames come late once its window goes back (a slow machine, a page that eases)', () => {
  for (const lag of [600, 1000, 2500, 4000]) {
    it(`is held at the device height when the first frame comes ${lag} ms late`, () => {
      const b = new Board(debounced(600));
      b.offLag = lag;
      b.run(30000);
      expect(b.drawn).toBe(DEVICE);
      expect(b.asked).toBe(false);
    });
  }

  it('is still followed within a second when the content that arrived is no answer and the frames are not late', () => {
    const b = new Board(jumps(900, 1010, 2000));
    b.run(2000);
    b.run(1000);
    expect(b.drawn).toBe(1010);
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

  it('is told apart from one that sizes itself to its window by what it does with the window, not by the numbers', () => {
    // 439 over 200, then 765 over 439: ratio 1.36 by chance, as recorded on /h/grow in a board of 20.
    const grow: Page = (_w, at) =>
      at < 400 ? 439 : 765 + Math.floor(Math.min(6000, Math.max(0, at - 800)) / 1000) * 326;
    const b = new Board(grow);
    b.run(20_000);
    expect(b.fit).not.toBeNull();
    expect(b.fit).toBe(grow(0, 20_000));
  });
});

describe('content that arrives a moment after the page loads', () => {
  for (const at of [1600, 2000, 2400]) {
    it(`is drawn at the next reading, not after the question, when a list of 2500 px arrives at ${at} ms`, () => {
      // A spinner of the window's height, asked 1.2 s after it settled, when the list comes.
      const b = new Board(jumps(908, 3408, at));
      const behind = b.behindFor(10_000);
      expect(b.fit).toBe(3408);
      expect(behind).toBeLessThanOrEqual(200);
      // The list is on the screen the reading after it came, and the screen never went below its page.
      expect(b.timeline.find((t) => t.height === 3408)?.at).toBeLessThanOrEqual(at + 200);
      expect(b.shown).toEqual([...b.shown].sort((x, y) => x - y));
    });
  }

  it('is followed at once when it is a small block that arrives, in step with the window or not', () => {
    for (const px of [20, 60, 128, 300, 600]) {
      const b = new Board(jumps(908, 908 + px, 2000));
      b.run(12_000);
      expect(b.fit, `${px}`).toBe(908 + px);
    }
  });

  it('is followed at once when it arrives while the page is asked, and the page is asked again later if it was never found', () => {
    const b = new Board(jumps(908, 3408, 1800));
    b.run(1600);
    expect(b.nudged).toBe(true);
    b.run(400);
    expect(b.nudged).toBe(false);
    expect(b.fit).toBe(3408);
  });
});

describe('content that arrives as the load question is on', () => {
  for (const px of [100, 110, 120, 125, 128, 150, 300]) {
    it(`is drawn within 600 ms when it is ${px} px, whether it fits what a window the question makes taller would add or not`, () => {
      const b = new Board(jumps(900, 900 + px, 2000));
      b.run(1800);
      expect(b.nudges).toBe(1);
      b.run(200);
      const arrived = b.now;
      b.run(600);
      const drawnAt = b.timeline.find((t) => t.height === 900 + px)?.at ?? Number.POSITIVE_INFINITY;
      expect(drawnAt - arrived, `${px} px`).toBeLessThanOrEqual(600);
      b.run(6000);
      expect(b.drawn).toBe(900 + px);
    });
  }

  it('is voided, with the window put back at once, when a page that answered the taller window gives none of it back', () => {
    const b = new Board(jumps(900, 1010, 2000));
    b.run(2300);
    expect(b.asked).toBe(false);
  });
});

describe('a page that grows by itself in equal steps', () => {
  for (const [every, px] of [
    [50, 40],
    [1000, 300],
    [2000, 300],
    [4000, 300],
    [5000, 300],
    [5000, 600],
    [3000, 1200],
    [1000, 40],
    [2000, 60],
  ]) {
    it(`is followed within a reading of each step, however often, when it grows by ${px} px every ${every} ms`, () => {
      const n = every === 50 ? 60 : 12;
      const b = new Board(grows(px, every, n));
      const behind = b.behindFor(Math.min(120_000, n * every + 20_000));
      expect(b.fit).toBe(Math.min(1000 + px * n, MAX_FOLLOWED_HEIGHT));
      expect(behind).toBeLessThanOrEqual(200);
      expect(b.shown).toEqual([...b.shown].sort((x, y) => x - y));
    });
  }

  it('is asked about its staircase once or twice and then not again until it has climbed a good way (/feed, lines of 36 px)', () => {
    const feed: Page = (_w, at) => 1000 + Math.floor(at / 5000) * 36;
    const b = new Board(feed);
    expect(b.behindFor(120_000)).toBeLessThanOrEqual(200);
    expect(b.nudges).toBeLessThanOrEqual(3);
    expect(b.fit).toBe(feed(0, 120_000));
  });

  it('is not asked again and again when its lines come 3, 3 and 6 s apart (the feed that was held again and again)', () => {
    const gaps = [3000, 3000, 6000];
    const times: number[] = [];
    for (let t = 0, i = 0; times.length < 40; t += gaps[i++ % gaps.length]) times.push(t + 3000);
    const feed: Page = (_w, at) => 800 + 36 * times.filter((t) => t <= at).length;
    const b = new Board(feed);
    expect(b.behindFor(150_000)).toBeLessThanOrEqual(200);
    expect(b.nudges).toBeLessThanOrEqual(4);
    expect(b.fit).toBe(feed(0, 150_000));
  });

  it('is followed to every step by a feed of 36 px lines when the same gap comes between them and the questions', () => {
    const b = new Board(grows(36, 1500, 40));
    expect(b.behindFor(80_000)).toBeLessThanOrEqual(200);
    expect(b.nudges).toBeLessThanOrEqual(3);
  });
});

describe('ordinary pages that change in other ways', () => {
  it('follows a burst of 40 px every 100 ms, a page opened and closed, and steps of every size, each within a reading', () => {
    const burst: Page = (_w, at) => 1000 + Math.min(60, Math.floor(at / 100)) * 40;
    const accordion: Page = (_w, at) =>
      1200 + (at >= 1500 && at < 9000 ? 400 : 0) + (at >= 4500 && at < 9000 ? 400 : 0);
    const vsteps =
      (sizes: number[], every: number): Page =>
      (_w, at) =>
        1000 + sizes.slice(0, Math.max(0, Math.floor((at - 1000) / every) + 1)).reduce((a, x) => a + x, 0);
    const pages: [string, Page, number?][] = [
      ['burst', burst],
      ['accordion', accordion],
      ['vsteps 300 350 260 420 300', vsteps([300, 350, 260, 420, 300], 2000)],
      ['vsteps 300 x3 then 1500', vsteps([300, 300, 300, 1500], 2000)],
      ['vsteps 300 x3 then 60 x3', vsteps([300, 300, 300, 60, 60, 60], 2000)],
      // A block of this size that lands in the question put again, which waits for a window given back as long as there
      // is, is drawn when the next block lands: the limit named in SPEC.md (a page of such blocks, two seconds apart).
      ['vsteps of 128 px', vsteps([128, 128, 128, 128, 128, 128], 2000), 2200],
    ];
    for (const [name, page, bound = 1200] of pages) {
      const b = new Board(page);
      // Content that landed in the second of a question that it could be the answer to is seen a second late, once.
      expect(b.behindFor(30_000), name).toBeLessThanOrEqual(bound);
      expect(b.fit, name).toBe(Math.min(page(0, 30_000), MAX_FOLLOWED_HEIGHT));
    }
  });

  it('follows very tall pages up to the cap, however it comes', () => {
    for (const page of [ordinary(9000), grows(1500, 1000, 8, 500, 3000)]) {
      const b = new Board(page);
      b.run(20_000);
      expect(b.fit).toBe(MAX_FOLLOWED_HEIGHT);
    }
  });

  it('asks a window-sized page that a screen is held still for, as it climbs', () => {
    const b = new Board(tied(300));
    b.held = true;
    b.run(8000);
    expect(b.fit).toBeNull();
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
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
    b.run(30_000);
    expect(b.fit).toBeNull();
    expect(b.shown.slice(-1)[0]).toBe(DEVICE);
    // A long page that becomes window-sized climbs its steps from where it stood: three of them to the cap.
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(MAX_FOLLOWED_HEIGHT);
  });

  it('ends held at the device height when a short page does, however late', () => {
    const late = debounced(1500);
    const b = new Board((window, at, since) => (at < 8000 ? 800 : late(window, at, since)));
    b.run(120_000);
    expect(b.fit).toBeNull();
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300 + 300);
  });
});

describe('a page that answers a window late', () => {
  for (const ms of [200, 800, 1000, 1500, 2000, 3000, 5000]) {
    it(`ends held at the device height, climbing no more than three steps, when it answers after ${ms} ms (/h/windeb?ms=${ms})`, () => {
      const b = new Board(debounced(ms));
      b.run(120_000);
      expect(b.fit).toBeNull();
      expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
      expect(b.shown.slice(-1)[0]).toBe(DEVICE);
    });
  }

  it('is not asked, on one late answer, as an ordinary page that grew once (/h/ordacc)', () => {
    const b = new Board((_window, at) => (at < 3000 ? 1639 : 2039));
    b.run(20_000);
    // Asked once when it loaded, as every page that fits its screen is, and not again for growing.
    expect(b.nudges).toBe(1);
    expect(b.fit).toBe(2039);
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

  it('never climbs more than three steps while it is used, whatever its page does, and is asked the moment it is let go', () => {
    const b = new Board(tied(300));
    b.inUse = true;
    b.run(60_000);
    expect(b.nudges).toBe(0);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
    // Let go, it is asked within half a second and found to follow its window.
    b.inUse = false;
    b.run(600);
    expect(b.nudges).toBe(1);
    b.run(8000);
    expect(b.fit).toBeNull();
    expect(b.shown.at(-1)).toBe(DEVICE);
    // The climb the person was spared isn't drawn while the page is asked.
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
  });

  it('is never asked while it is, when it answers late, however its screen climbs', () => {
    const b = new Board(debounced(1500));
    b.inUse = true;
    b.run(60_000);
    expect(b.nudges).toBe(0);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
    b.inUse = false;
    b.run(1500);
    expect(b.nudges).toBe(1);
    b.run(10_000);
    expect(b.fit).toBeNull();
  });

  it('goes no further than the block a click opens when it is used while its staircase is being asked about (/h/tiedmenu used from load)', () => {
    // Tied to its window; a click at 800 ms opens a menu of 700 px, as the board's first question is still on its way.
    let clicked = Number.POSITIVE_INFINITY;
    const b = new Board((window, at) => window + 300 + (at >= clicked ? 700 : 0));
    while (b.nudges === 0) b.run(200);
    b.inUse = true;
    clicked = b.now + 200;
    b.press();
    b.run(30_000);
    expect(b.nudges).toBe(1);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300 + 700 + 300);
  });

  it('stays where it stands when its menu is clicked open after it was left there for a person (the pointer on it for seconds first)', () => {
    let clicked = Number.POSITIVE_INFINITY;
    const b = new Board((window, at) => window + 300 + (at >= clicked ? 700 : 0));
    while (b.nudges === 0) b.run(200);
    b.inUse = true;
    b.run(3000);
    clicked = b.now + 200;
    b.press();
    b.run(10_000);
    expect(b.nudges).toBe(1);
    expect(Math.max(...b.shown)).toBeLessThanOrEqual(DEVICE + 3 * 300);
  });

  it('follows every step of a page that was asked at load and found not tied, however long it is used (rows added with Enter, a feed read)', () => {
    const page = grows(40, 2300, 20, 3000, 900);
    const b = new Board(page);
    b.run(2900);
    expect(b.nudges).toBe(1);
    b.inUse = true;
    for (let i = 0; i < 12; i++) {
      b.run(2300);
      expect(b.drawn, `step ${i}`).toBe(page(b.window, b.now));
    }
    expect(b.nudges).toBe(1);
  });

  it('follows rows a person types in, one at a time, though the page has never been asked (a key counts as a press)', () => {
    const step = 2400;
    const page: Page = (_w, at) => 900 + 40 * Math.max(0, Math.floor((at - 800) / step) + 1);
    const b = new Board(page);
    b.inUse = true;
    b.run(600);
    for (let i = 0; i < 10; i++) {
      // The key comes just before the row does.
      b.run(step - 400);
      b.press();
      b.run(400);
      expect(b.drawn, `row ${i}`).toBe(page(b.window, b.now));
    }
    expect(b.nudges).toBe(0);
  });

  it('is still held when it was never asked and climbs by itself while it is used, with no one pressing anything', () => {
    const b = new Board(grows(300, 1000, 20));
    b.inUse = true;
    b.run(15_000);
    expect(b.nudges).toBe(0);
    expect(b.drawn).toBeLessThanOrEqual(1000 + 4 * 300);
  });

  it('shows each section a person opens at once, however many, though no one asks it (the sections one by one)', () => {
    // 426 px a click, 3.3 s apart, with the pointer on the screen all the time.
    const opened: number[] = [];
    const page: Page = (_w, at) => 1000 + 426 * opened.filter((t) => t <= at).length;
    const b = new Board(page);
    b.inUse = true;
    b.run(3000);
    for (let i = 0; i < 6; i++) {
      opened.push(b.now + 200);
      b.press();
      b.run(200);
      expect(b.drawn, `section ${i + 1}`).toBe(1000 + 426 * (i + 1));
      b.run(3100);
    }
    expect(b.nudges).toBe(0);
  });

  it('shows what a person opens at once even when it is a big block, and when they open it after a long time', () => {
    const opened: number[] = [];
    const page: Page = (_w, at) => 1000 + opened.filter((t) => t <= at).length * 1500;
    const b = new Board(page);
    b.inUse = true;
    b.run(2000);
    for (let i = 0; i < 2; i++) {
      opened.push(b.now + 200);
      b.press();
      b.run(200);
      expect(b.drawn).toBe(Math.min(4000, 1000 + 1500 * (i + 1)));
      b.run(4000);
    }
  });

  it('stands still where it is, however far its page grows by itself in steps, until it is let go, and then follows', () => {
    const b = new Board(grows(300, 1000, 20));
    b.inUse = true;
    b.run(15_000);
    expect(b.nudges).toBe(0);
    expect(b.drawn).toBeLessThanOrEqual(1000 + 4 * 300);
    b.inUse = false;
    b.run(12_000);
    expect(b.fit).toBe(MAX_FOLLOWED_HEIGHT);
  });
});

/** A page that is `from` px tall, and from `at` on is sized to its window plus `extra` (an SPA route to a window-sized view). */
const becomesTied =
  (from: number, at: number, extra = 100): Page =>
  (window, now) =>
    now < at ? from : window + extra;
/**
 * A page sized to its window (`ratio` times it, and `extra` below) that answers a window going out after `on` ms and going
 * back after `off` ms (winvar), from a window of `from`.
 */
const slowBack = (on: number, off: number, extra = 300, ratio = 1, from = DEVICE): Page => {
  let lastWindow = from;
  let delay = on;
  let shown = ratio * from + extra;
  return (window, at, since = 0) => {
    if (window !== lastWindow) {
      delay = window > lastWindow ? on : off;
      lastWindow = window;
    }
    if (at - since >= delay) shown = ratio * window + extra;
    return Math.round(shown);
  };
};

describe('a screen that is never left stuck', () => {
  it('goes back to the device height when a window-sized page was used, and let go, after it ran to the cap (an SPA route)', () => {
    const b = new Board(becomesTied(900, 5000));
    b.run(4500);
    b.inUse = true;
    b.run(40_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    b.inUse = false;
    b.run(15_000);
    expect(b.drawn).toBe(DEVICE);
    expect(b.asked).toBe(false);
  });

  it('is not asked at the cap while it is out of view, and is asked as soon as it is seen again, however long it was away', () => {
    const b = new Board(becomesTied(900, 5000));
    b.unseen = true;
    b.run(100_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    const before = b.nudges;
    // Before, the cap's question was put at 10 s, 40 s, 130 s… and each one, undecided, put the next further off.
    b.run(120_000);
    expect(b.nudges).toBe(before);
    b.unseen = false;
    b.run(10_000);
    expect(b.drawn).toBe(DEVICE);
  });

  it('asks a screen found at the cap as soon as it is not used, whatever else is known of it', () => {
    const b = new Board(becomesTied(900, 5000));
    b.run(4500);
    b.inUse = true;
    b.run(40_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    const before = b.nudges;
    b.inUse = false;
    b.run(1000);
    expect(b.nudges).toBe(before + 1);
  });

  it('is asked once and left at the cap when a page there is not tied, until it shrinks below it', () => {
    const b = new Board(ordinary(6000));
    b.run(120_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    expect(b.nudges).toBeLessThanOrEqual(2);
  });

  it('is asked again only after a longer and longer wait when its page at the cap grows by itself while asked', () => {
    const b = new Board(grows(400, 400, 1000, 1000, 1000));
    b.run(180_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    expect(b.nudges).toBeLessThanOrEqual(6);
  });

  it('is asked when it is let go after it climbed a staircase while it was used, though it was asked at load', () => {
    const page = grows(300, 1500, 4, 3000, 900);
    const b = new Board(page);
    b.run(2900);
    expect(b.nudges).toBe(1);
    b.inUse = true;
    b.run(12_000);
    expect(b.nudges).toBe(1);
    expect(b.drawn).toBe(page(b.window, b.now));
    b.inUse = false;
    b.run(1500);
    expect(b.nudges).toBe(2);
  });

  it('is not asked on being let go when it only had one of its rows typed in', () => {
    const page = grows(40, 2400, 6, 3100, 900);
    const b = new Board(page);
    b.run(2900);
    b.inUse = true;
    // Each row comes just after a key.
    for (let i = 0; i < 6; i++) {
      b.press();
      b.run(2400);
    }
    b.inUse = false;
    b.run(3000);
    expect(b.nudges).toBe(1);
  });
});

describe('a screen that is asked wherever it stands', () => {
  it('goes back to the device height when a window-sized view with a spinner was used, let go, and is held still', () => {
    const b = new Board(becomesTied(900, 5000));
    b.run(4500);
    b.inUse = true;
    b.run(40_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    b.inUse = false;
    b.held = true;
    b.run(15_000);
    expect(b.drawn).toBe(DEVICE);
    expect(b.asked).toBe(false);
  });

  it('takes content that stayed where it was, in a held screen whose frames rendered, for a page that is not tied: one question, then left', () => {
    for (const held of [false, true]) {
      const b = new Board(ordinary(6000));
      b.held = held;
      let nudgedMs = 0;
      b.run(300_000, () => {
        if (b.asked) nudgedMs += 200;
      });
      expect(b.nudges, `held ${held}`).toBe(1);
      expect(nudgedMs, `held ${held}`).toBeLessThanOrEqual(3200);
      expect(Reflect.get(b.watch, 'capSettled')).toBe(true);
      expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    }
  });

  it('is not asked again at the cap while its page grows in small steps, a feed past the cap whose items come after its question', () => {
    const b = new Board((_w, now) => 5000 + 136 * Math.floor(now / 4000));
    b.run(300_000);
    expect(b.nudges).toBe(1);
  });

  it('is asked again at the cap when its page grows by a good deal in one reading, however slowly it got there', () => {
    const b = new Board((_w, now) => (now < 100_000 ? 5000 + 136 * Math.floor(now / 4000) : 9500));
    b.run(160_000);
    expect(b.nudges).toBe(2);
  });

  it('is given three seconds at the cap to answer the taller window, and what is slower is not told', () => {
    for (const [on, answered] of [
      [2400, true],
      [3800, false],
    ] as const) {
      const b = new Board(slowBack(on, 300, 300, 1, MAX_FOLLOWED_HEIGHT), MAX_FOLLOWED_HEIGHT);
      let nudgedMs = 0;
      b.run(20_000, () => {
        if (b.asked) nudgedMs += 200;
      });
      expect(b.drawn, `${on}`).toBe(answered ? DEVICE : MAX_FOLLOWED_HEIGHT);
      if (!answered) expect(nudgedMs).toBeLessThanOrEqual(3600 + 3600);
    }
  });

  it('is waited for at the cap: three seconds for its answer to the taller window, and up to nine for the window going back', () => {
    for (const [on, off] of [
      [2500, 1500],
      [300, 8000],
      [2400, 8500],
      [300, 1800],
    ]) {
      const b = new Board(slowBack(on, off, 300, 1, MAX_FOLLOWED_HEIGHT), MAX_FOLLOWED_HEIGHT);
      // Found tied by its first question; what follows is the page asked again, which the simulated lag does not hold for.
      b.run(Math.max(on + off, 3000) + 2500);
      expect(b.drawn, `${on}/${off}`).toBe(DEVICE);
    }
  });

  it('is asked again at the cap once it was used and let go, however it was found before (a landing just above the cap, then a window-sized view that is not far from it)', () => {
    const b = new Board((w, now) => (now < 20_000 ? 4400 : w + 300));
    b.run(15_000);
    expect(b.drawn).toBe(MAX_FOLLOWED_HEIGHT);
    b.inUse = true;
    b.run(30_000);
    b.inUse = false;
    b.run(20_000);
    expect(b.drawn).toBe(DEVICE);
  });

  it('is asked again at the cap when its page changes a good deal, even if it is never used', () => {
    const b = new Board((w, now) => (now < 40_000 ? 6000 : w + 100));
    b.run(120_000);
    expect(b.drawn).toBe(DEVICE);
  });

  it('is asked again at the cap no more than a few times when its page keeps changing a good deal', () => {
    const b = new Board((_w, now) => 6000 + 1000 * Math.floor(now / 4000));
    b.run(180_000);
    expect(b.nudges).toBeLessThanOrEqual(6);
  });
});

describe('content that arrives as a question is put after a screen was let go', () => {
  it('is drawn within a second and a half, and not after the window has been waited for as long as there is', () => {
    const page: Page = (_w, now) =>
      900 + 300 * Math.min(4, Math.max(0, Math.floor((now - 3000) / 1500) + 1)) + (now >= 15_300 ? 120 : 0);
    const b = new Board(page);
    b.run(2900);
    b.inUse = true;
    b.run(12_000);
    expect(b.drawn).toBe(2100);
    b.inUse = false;
    b.run(1700);
    expect(b.now).toBeGreaterThan(15_300);
    expect(b.drawn).toBe(2220);
  });
});

describe('a question put again after a block was taken for its answer', () => {
  it('is made with a taller window, so that a second block of the same size is not taken for its answer too', () => {
    const page: Page = (_w, now) => 1200 + (now >= 2000 ? 128 : 0) + (now >= 7000 ? 128 : 0);
    const b = new Board(page);
    b.run(6800);
    expect(b.nudges).toBe(2);
    expect(b.nudgeSizes).toEqual([NUDGE, NUDGE_RETRY]);
    b.run(1600);
    expect(b.drawn).toBe(1456);
  });

  it('still tells a page tied by more or less than its window, and one that answers late, with either', () => {
    for (const ratio of [1, 1.5, 2]) {
      const b = new Board(slowBack(200, 2500, 300, ratio));
      b.run(90_000);
      expect(b.drawn, `ratio ${ratio}`).toBe(DEVICE);
      expect(b.asked).toBe(false);
    }
  });
});

describe('a question whose window was not given back in time', () => {
  it('is put again with all the time there is, and a block that arrived is not taken for a page that grows by itself', () => {
    const b = new Board(jumps(900, 1020, 2000));
    b.run(2000);
    expect(b.nudges).toBe(1);
    b.run(6000);
    expect(b.nudges).toBe(2);
    expect(b.drawn).toBe(1020);
    expect(b.watch.stairs.count).toBe(0);
  });

  it('finds a tied page whose window is given back much later than it was answered (winvar)', () => {
    for (const [on, off] of [
      [200, 2500],
      [400, 3000],
      [200, 1600],
      [2500, 200],
    ]) {
      const b = new Board(slowBack(on, off));
      b.run(60_000);
      expect(Math.max(...b.shown), `${on}/${off} climbed`).toBeLessThan(MAX_FOLLOWED_HEIGHT);
      expect(b.drawn, `${on}/${off}`).toBe(DEVICE);
      expect(b.asked).toBe(false);
    }
  });
});

describe('what makes a page worth asking', () => {
  const ctx = (now: number, fit: number | null | undefined, drawn: number, free = true) => ({ now, fit, drawn, free });

  it('follows a page that grew twice running as ever, and asks it at once, with the window as much taller as it is made', () => {
    const w = new ScreenWatch();
    expect(w.hear({ height: 1144, viewport: 844 }, ctx(0, undefined, 844))).toEqual([
      { follow: { height: 1144, viewport: 844 } },
    ]);
    expect(w.hear({ height: 1444, viewport: 1144 }, ctx(200, 1144, 1144))).toEqual([
      { follow: { height: 1444, viewport: 1144 } },
    ]);
    expect(w.hear({ height: 1744, viewport: 1444 }, ctx(400, 1444, 1444))).toEqual([
      { follow: { height: 1744, viewport: 1444 } },
      { nudge: true, by: NUDGE },
    ]);
    expect(w.asking).toBe(true);
  });

  it('is given as long again as the page took to answer when it answered late, up to a limit', () => {
    const slow = new ScreenWatch();
    slow.hear({ height: 1144, viewport: 844 }, ctx(0, undefined, 844));
    slow.hear({ height: 1444, viewport: 1144 }, ctx(8000, 1144, 1144));
    slow.hear({ height: 1744, viewport: 1444 }, ctx(16_000, 1444, 1444));
    // The taller window is reported with the content where it was, 300 ms later; the page took 8 s to answer a move.
    slow.hear({ height: 1744, viewport: 1744 + NUDGE }, ctx(16_300, 1744, 1744));
    expect(slow.again(ctx(16_300 + PROBE_MAX - 1, 1744, 1744))).toEqual([]);
    expect(slow.again(ctx(16_300 + PROBE_MAX, 1744, 1744))[0]).toEqual({ nudge: false });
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
    expect(w.again(ctx(100_000, 900, 900, true))).toEqual([{ nudge: true, by: NUDGE }]);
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

  it('asks a screen held still about a staircase, not for its own sake', () => {
    const b = new Board(ordinary(900));
    const held = { now: 0, fit: undefined, drawn: DEVICE, free: true, held: true };
    expect(b.watch.hear({ height: 900, viewport: DEVICE }, held)).toEqual([
      { follow: { height: 900, viewport: DEVICE } },
    ]);
    expect(b.watch.wake()).toBeUndefined();
  });
});

describe('a question', () => {
  /** An ordinary page of `height` that is asked once it has loaded, its window now `NUDGE` taller. */
  const asked = (height = 1200) => {
    const b = new Board(ordinary(height));
    b.run(2000);
    expect(b.nudged).toBe(true);
    return b;
  };

  it('puts the window back and follows a page whose content stayed where it was', () => {
    const b = asked();
    b.run(PROBE_WAIT + 400);
    expect(b.nudged).toBe(false);
    expect(b.fit).toBe(1200);
  });

  it('is voided by content that moved by more than the window did, which is followed at once', () => {
    const b = asked();
    const before = b.now;
    b.reload;
    b.run(0);
    b.do(
      b.watch.hear(
        { height: 1200 + 2 * NUDGE + 400, viewport: b.window },
        { now: before, fit: b.fit, drawn: b.drawn, free: true },
      ),
    );
    expect(b.nudged).toBe(false);
    expect(b.fit).toBe(1200 + 2 * NUDGE + 400);
  });

  it('is dropped, the window put back, and asked again later, when a dialog opens before the page answers', () => {
    const b = asked();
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

  it('is dropped, the window put back, when someone starts using the screen', () => {
    const b = asked();
    b.inUse = true;
    b.run(200);
    expect(b.nudged).toBe(false);
    expect(b.watch.asking).toBe(false);
  });

  it('is given up when the taller window is never reported', () => {
    const silent = new ScreenWatch();
    const ctx = { now: 0, fit: 1200 as number | null, drawn: 1200, free: true };
    silent.hear({ height: 1200, viewport: 1200 }, ctx);
    expect(silent.again({ ...ctx, now: 1300 })).toEqual([{ nudge: true, by: NUDGE }]);
    expect(silent.asking).toBe(true);
    expect(silent.again({ ...ctx, now: 7000 })).toEqual([{ nudge: false }]);
    expect(silent.asking).toBe(false);
  });

  it('decides nothing from content that no frame has drawn since the window changed', () => {
    const ctx = (now: number) => ({ now, fit: 1200 as number | null, drawn: 1200, free: true });
    const w = new ScreenWatch();
    w.hear({ height: 1200, viewport: 1200 }, ctx(0));
    expect(w.again(ctx(1300))).toEqual([{ nudge: true, by: NUDGE }]);
    w.hear({ height: 1200, viewport: 1200 + NUDGE, rendered: false }, ctx(1500));
    expect(w.again(ctx(8000))).toEqual([{ nudge: false }]);
    expect(w.asking).toBe(false);
  });

  it('is taken to stay put once a frame has been drawn and it has not moved', () => {
    const ctx = (now: number) => ({ now, fit: 1200 as number | null, drawn: 1200, free: true });
    const w = new ScreenWatch();
    w.hear({ height: 1200, viewport: 1200 }, ctx(0));
    w.again(ctx(1300));
    w.hear({ height: 1200, viewport: 1200 + NUDGE, rendered: false }, ctx(1500));
    w.hear({ height: 1200, viewport: 1200 + NUDGE, rendered: true }, ctx(1700));
    expect(w.again(ctx(1700 + PROBE_WAIT + 10))).toEqual([
      { nudge: false },
      { follow: { height: 1200, viewport: 1200 + NUDGE, rendered: true } },
    ]);
  });

  it('is not made to decide by content that moved with the window and stayed there: that is a page growing by itself', () => {
    const b = new Board((_w, at) => (at < 1700 ? 1200 : 1328));
    b.run(1600);
    expect(b.nudged).toBe(true);
    b.run(6000);
    expect(b.fit).toBe(1328);
    expect(b.nudged).toBe(false);
  });
});
