import { describe, expect, it, vi } from 'vitest';
import { FRAME_CAP_MS, FrameHold, LOOP_FRAMES, LOOP_MS, LOOP_TIMER_MS, MAX_KEPT } from './frameHold.ts';

/** The browser's own animation frames, run by hand with a clock: ids count up, as Chrome's do. */
function browserFrames() {
  let next = 1;
  let waiting = new Map<number, FrameRequestCallback>();
  let clock = 0;
  return {
    request: (cb: FrameRequestCallback) => {
      const id = next++;
      waiting.set(id, cb);
      return id;
    },
    cancel: (id: number) => {
      waiting.delete(id);
    },
    /** One frame, `ms` after the last: everything asked for before it runs, with its time. */
    frame(ms = 16) {
      clock += ms;
      const now = waiting;
      waiting = new Map();
      for (const cb of now.values()) cb(clock);
    },
    /** Time passing with no frame, as between timer ticks. */
    wait(ms: number) {
      clock += ms;
    },
    get pending() {
      return waiting.size;
    },
    /** The last id handed out. */
    get last() {
      return next - 1;
    },
    get clock() {
      return clock;
    },
  };
}

function setUp() {
  const browser = browserFrames();
  const report = vi.fn();
  const hold = new FrameHold(browser.request, browser.cancel, report, () => browser.clock);
  return { browser, hold, report };
}

/** A page that redraws every frame, counting them. */
function startLoop(hold: FrameHold) {
  const times: number[] = [];
  const tick = (t: number) => {
    times.push(t);
    hold.request(tick);
  };
  hold.request(tick);
  return times;
}

/** Frames until a loop has run long enough to count as one. */
const ESTABLISHED = Math.max(LOOP_FRAMES, Math.ceil(LOOP_MS / 16)) + 2;

function run(browser: ReturnType<typeof browserFrames>, frames: number) {
  for (let i = 0; i < frames; i++) browser.frame();
}

describe('FrameHold', () => {
  it('says how long the page’s frames have been running, from the frames delivered: null before the first', () => {
    const { browser, hold } = setUp();
    startLoop(hold);
    browser.wait(5000);
    expect(hold.ranFor()).toBeNull();
    browser.frame();
    expect(hold.ranFor()).toBe(0);
    run(browser, 10);
    expect(hold.ranFor()).toBe(160);
  });

  it('counts a frame that comes long after the last for no more than FRAME_CAP_MS: time the screen was not drawn is not time to arrive', () => {
    const { browser, hold } = setUp();
    startLoop(hold);
    browser.frame();
    browser.frame(60_000);
    browser.frame(3_600_000);
    expect(hold.ranFor()).toBe(2 * FRAME_CAP_MS);
  });

  it('counts a frame once however many callbacks it runs', () => {
    const { browser, hold } = setUp();
    startLoop(hold);
    startLoop(hold);
    browser.frame();
    run(browser, 4);
    expect(hold.ranFor()).toBe(64);
  });

  it('passes frames straight through while not held', () => {
    const { browser, hold } = setUp();
    const cb = vi.fn();
    hold.request(cb);
    browser.frame();
    expect(cb).toHaveBeenCalledWith(16);
  });

  it('stops a page that has redrawn every frame for a second, and lets it carry on when released', () => {
    const { browser, hold } = setUp();
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    // The frame already asked for arrives, and is kept rather than run; nothing more is asked of the browser.
    browser.frame();
    const ran = times.length;
    expect(browser.pending).toBe(0);
    for (let i = 0; i < 10; i++) browser.frame(1000);
    expect(times).toHaveLength(ran);
    expect(hold.held).toBe(true);

    hold.release();
    browser.frame();
    // It runs on the next real frame, with that frame's time, as after a tab in the background.
    expect(times.at(-1)).toBe(browser.clock);
    browser.frame();
    expect(times).toHaveLength(ran + 2);
    expect(hold.held).toBe(false);
  });

  it('lets a loop that started while held run its first second, then holds it', () => {
    const { browser, hold } = setUp();
    hold.hold();
    const times = startLoop(hold);
    run(browser, 10);
    expect(times).toHaveLength(10);
    run(browser, ESTABLISHED);
    const ran = times.length;
    run(browser, 20);
    expect(times).toHaveLength(ran);
    expect(ran).toBeLessThan(ESTABLISHED + 10);
  });

  it('runs a one-off frame, and a frame asked for from a timer, while held', () => {
    const { browser, hold } = setUp();
    hold.hold();
    const once = vi.fn();
    hold.request(once);
    browser.frame();
    expect(once).toHaveBeenCalledOnce();
    // A timer asking for a frame every tick: each is a chain of its own, never a loop.
    let n = 0;
    for (let i = 0; i < 200; i++) {
      browser.wait(16);
      hold.request(() => n++);
      browser.frame(0);
    }
    expect(n).toBe(200);
    expect(hold.held).toBe(false);
  });

  it('runs the two frames of an enter or leave transition while held', () => {
    const { browser, hold } = setUp();
    hold.hold();
    const steps: string[] = [];
    hold.request(() => {
      steps.push('from');
      hold.request(() => steps.push('to'));
    });
    browser.frame();
    browser.frame();
    expect(steps).toEqual(['from', 'to']);
  });

  it('resolves `await new Promise(requestAnimationFrame)` while held', async () => {
    const { browser, hold } = setUp();
    hold.hold();
    const waited = new Promise((resolve) => hold.request(resolve));
    browser.frame();
    await expect(waited).resolves.toBe(16);
  });

  it('lets an animation shorter than a second finish while held', () => {
    const { browser, hold } = setUp();
    hold.hold();
    let frames = 0;
    const step = () => {
      frames++;
      if (frames < 20) hold.request(step);
    };
    hold.request(step);
    run(browser, 30);
    expect(frames).toBe(20);
  });

  it('counts each chain apart, so a one-off beside a held loop still runs', () => {
    const { browser, hold } = setUp();
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    const ran = times.length;
    const once = vi.fn();
    hold.request(once);
    browser.frame();
    expect(once).toHaveBeenCalledOnce();
    expect(times).toHaveLength(ran);
  });

  it('holds a loop again at once after the pointer only brushed past, and lets it run while in use', () => {
    const { browser, hold } = setUp();
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    hold.release();
    browser.frame();
    hold.hold();
    const ran = times.length;
    run(browser, 5);
    expect(times).toHaveLength(ran);
    hold.release();
    run(browser, 50);
    expect(times).toHaveLength(ran + 50);
  });

  it('gives every frame its own id, never one the browser gives too', () => {
    const { browser, hold } = setUp();
    const ids: number[] = [];
    const tick = () => ids.push(hold.request(tick));
    ids.push(hold.request(tick));
    run(browser, ESTABLISHED);
    hold.hold();
    run(browser, 3);
    hold.release();
    run(browser, 3);
    ids.push(hold.request(() => {}));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('cancels a kept frame by the id the page was given', () => {
    const { browser, hold } = setUp();
    let id = 0;
    let n = 0;
    const tick = () => {
      n++;
      id = hold.request(tick);
    };
    id = hold.request(tick);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    expect(hold.held).toBe(true);
    hold.cancel(String(id));
    expect(hold.held).toBe(false);
    const ran = n;
    hold.release();
    run(browser, 3);
    expect(n).toBe(ran);
  });

  it('runs what was kept in the order it was asked for, with the frame’s time', () => {
    const { browser, hold } = setUp();
    const order: string[] = [];
    const loop = (name: string) => {
      const tick = (t: number) => {
        if (t > 5000) order.push(name);
        hold.request(tick);
      };
      hold.request(tick);
    };
    loop('a');
    loop('b');
    loop('c');
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    browser.wait(5000);
    hold.release();
    browser.frame();
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('lets a released frame cancel one after it in the same batch, as the browser does', () => {
    const { browser, hold } = setUp();
    let secondId = 0;
    const second = vi.fn();
    let n = 0;
    const first = () => {
      n++;
      if (n === ESTABLISHED + 1) hold.cancel(secondId);
      hold.request(first);
    };
    const other = () => {
      second();
      secondId = hold.request(other);
    };
    hold.request(first);
    secondId = hold.request(other);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    second.mockClear();
    hold.release();
    browser.frame();
    expect(second).not.toHaveBeenCalled();
  });

  it('keeps everything if it is held again before the released frame comes', () => {
    const { browser, hold } = setUp();
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    const ran = times.length;
    hold.release();
    hold.hold();
    browser.frame();
    expect(times).toHaveLength(ran);
    expect(hold.held).toBe(true);
    hold.release();
    browser.frame();
    expect(times).toHaveLength(ran + 1);
  });

  it('asks for one frame however often it is released', () => {
    const { browser, hold } = setUp();
    startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    hold.release();
    hold.release();
    expect(browser.pending).toBe(1);
  });

  it('reports a kept callback that throws without stopping the rest', () => {
    const { browser, hold, report } = setUp();
    const error = new Error('page bug');
    let n = 0;
    const bad = () => {
      n++;
      hold.request(bad);
      if (n === ESTABLISHED + 1) throw error;
    };
    hold.request(bad);
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    const ran = times.length;
    hold.release();
    browser.frame();
    expect(report).toHaveBeenCalledWith(error);
    expect(times).toHaveLength(ran + 1);
  });

  it('calls back with no `this` and only the time, as the browser does', () => {
    const { browser, hold } = setUp();
    let seen: unknown[] = [];
    let self: unknown = 'unset';
    hold.request(function (this: unknown, ...args: unknown[]) {
      self = this;
      seen = args;
    });
    browser.frame();
    expect(self).toBeUndefined();
    expect(seen).toEqual([16]);
  });

  it('says when something starts and stops being held', () => {
    const { browser, hold } = setUp();
    const changes: boolean[] = [];
    hold.onChange = (held) => changes.push(held);
    startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    hold.release();
    browser.frame();
    expect(changes).toEqual([true, false]);
  });

  it('keeps no more than a few hundred frames, letting the oldest run instead', () => {
    const { browser, hold } = setUp();
    let ran = 0;
    // Many loops at once, all held.
    for (let i = 0; i < MAX_KEPT + 50; i++) {
      const tick = () => {
        ran++;
        hold.request(tick);
      };
      hold.request(tick);
    }
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    ran = 0;
    browser.frame();
    expect(hold.held).toBe(true);
    // The 50 over the cap were passed to the browser rather than kept, and ran on its next frame.
    expect(ran).toBe(50);
  });

  it('runs what was kept even if the page cancels the released frame’s id, which it was never given', () => {
    const { browser, hold } = setUp();
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    hold.release();
    // A page clearing every id below one it was just given: the release's own frame among them.
    hold.cancel(browser.last);
    browser.frame();
    const ran = times.length;
    browser.frame();
    expect(times.length).toBe(ran + 1);
    expect(hold.held).toBe(false);
  });

  it('asks again on the next release if the released frame never came', () => {
    const { browser, hold } = setUp();
    const times = startLoop(hold);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    hold.release();
    // Cancelled behind the hold's back, through a cancelAnimationFrame it doesn't stand in for.
    browser.cancel(browser.last);
    browser.frame();
    hold.hold();
    hold.release();
    const ran = times.length;
    browser.frame();
    expect(times.length).toBe(ran + 1);
    expect(hold.held).toBe(false);
  });

  it('runs a frame let past the cap even if the page cancels the id it runs under', () => {
    const { browser, hold } = setUp();
    let ran = 0;
    for (let i = 0; i < MAX_KEPT + 1; i++) {
      const tick = () => {
        ran++;
        hold.request(tick);
      };
      hold.request(tick);
    }
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    ran = 0;
    // The one over the cap went to the browser under an id the page never had.
    hold.cancel(browser.last);
    browser.frame();
    expect(ran).toBe(1);
  });

  it('says when a chain starts outside any frame, and after each frame whether it was a loop’s', () => {
    const { browser, hold } = setUp();
    const heard: string[] = [];
    hold.onFrame = (kind) => heard.push(kind);
    const times = startLoop(hold);
    expect(heard).toEqual(['start']);
    browser.frame();
    expect(heard).toEqual(['start', 'other']);
    run(browser, ESTABLISHED);
    expect(heard.at(-1)).toBe('loop');
    expect(heard.filter((k) => k === 'start')).toHaveLength(1);
    expect(times.length).toBe(ESTABLISHED + 1);
  });

  it('runs frames on when what hears about them throws', () => {
    const { browser, hold, report } = setUp();
    hold.onFrame = () => {
      throw new Error('ours');
    };
    const cb = vi.fn();
    hold.request(cb);
    browser.frame();
    expect(cb).toHaveBeenCalledOnce();
    expect(report).not.toHaveBeenCalled();
  });

  it('says whether a loop’s frame is running now, and passes on that a page timer ran', () => {
    const { browser, hold } = setUp();
    const inside: boolean[] = [];
    const tick = () => {
      inside.push(hold.inLoop);
      hold.request(tick);
    };
    hold.request(tick);
    run(browser, ESTABLISHED);
    expect(inside[0]).toBe(false);
    expect(inside.at(-1)).toBe(true);
    expect(hold.inLoop).toBe(false);
    const heard: [string, unknown][] = [];
    hold.onFrame = (kind, source) => heard.push([kind, source]);
    hold.timerRan('s1@2500');
    const first = () => {};
    hold.request(first);
    expect(heard).toEqual([
      ['timer', 's1@2500'],
      ['start', first],
    ]);
  });

  /** A page that asks for each frame from a timer its last frame set, `delay` later; `timer` runs the one waiting. */
  function startTimedLoop(hold: FrameHold, browser: ReturnType<typeof browserFrames>, delay: unknown) {
    let ran = 0;
    let waiting: (() => void) | null = null;
    const step = () => {
      ran++;
      waiting = hold.carried(() => void hold.request(step), delay);
    };
    hold.request(step);
    const timer = () => {
      const due = waiting;
      waiting = null;
      due?.();
    };
    const round = (rounds: number) => {
      for (let i = 0; i < rounds; i++) {
        browser.frame(33);
        timer();
      }
    };
    return { round, count: () => ran };
  }

  it('holds a loop that asks for each frame from a timer, and lets it carry on when released', () => {
    const { browser, hold } = setUp();
    const starts = vi.fn();
    hold.onFrame = (event) => event === 'start' && starts();
    const loop = startTimedLoop(hold, browser, 1000 / 30);
    loop.round(ESTABLISHED);
    hold.hold();
    loop.round(1);
    const ran = loop.count();
    loop.round(20);
    expect(loop.count()).toBe(ran);
    expect(hold.held).toBe(true);
    // One chain all along, so no news from outside the loop.
    expect(starts).toHaveBeenCalledOnce();
    hold.release();
    loop.round(5);
    expect(loop.count()).toBe(ran + 5);
  });

  it('never holds what draws on a slower timer: a clock, a rotating card', () => {
    const { browser, hold } = setUp();
    const loop = startTimedLoop(hold, browser, LOOP_TIMER_MS + 1);
    loop.round(ESTABLISHED);
    hold.hold();
    loop.round(10);
    expect(loop.count()).toBe(ESTABLISHED + 10);
  });

  it('reads a timer’s delay as the browser does', () => {
    for (const [delay, held] of [
      [undefined, true],
      ['16', true],
      ['soon', true],
      ['1000', false],
    ] as const) {
      const { browser, hold } = setUp();
      const loop = startTimedLoop(hold, browser, delay);
      loop.round(ESTABLISHED);
      hold.hold();
      loop.round(3);
      expect(hold.held, String(delay)).toBe(held);
    }
  });

  it('runs a one-off frame asked for from a timer a loop’s frame set', () => {
    const { browser, hold } = setUp();
    const once = vi.fn();
    let later = () => {};
    const tick = () => {
      later = hold.carried(() => void hold.request(once), 0);
      hold.request(tick);
    };
    hold.request(tick);
    run(browser, ESTABLISHED);
    hold.hold();
    browser.frame();
    later();
    browser.frame();
    expect(once).toHaveBeenCalledOnce();
    expect(hold.held).toBe(true);
  });

  it('is done with a timer that throws: a frame asked for after it starts a chain of its own', () => {
    const { browser, hold } = setUp();
    let later = () => {};
    const step = () => {
      later = hold.carried(() => {
        throw new Error('page bug');
      }, 0);
      hold.request(step);
    };
    hold.request(step);
    run(browser, ESTABLISHED);
    const start = vi.fn();
    hold.onFrame = start;
    expect(() => later()).toThrow('page bug');
    hold.request(step);
    expect(start).toHaveBeenCalledWith('start', step);
  });

  it('runs a carried timer with its own `this` and arguments, and leaves one set outside a frame as it is', () => {
    const { browser, hold } = setUp();
    const fn = vi.fn(function (this: unknown, ..._args: unknown[]) {
      return this;
    });
    expect(hold.carried(fn, 0)).toBe(fn);
    let later: typeof fn | undefined;
    hold.request(() => {
      later = hold.carried(fn, 0);
    });
    browser.frame();
    const self = {};
    expect(later?.call(self, 'a', 2)).toBe(self);
    expect(fn).toHaveBeenCalledWith('a', 2);
  });
});

describe('FrameHold, a loop through promises', () => {
  /** As `setUp`, with the microtasks after each frame's callbacks run, as the browser runs them. */
  function setUpPromises() {
    const browser = browserFrames();
    const hold = new FrameHold(browser.request, browser.cancel, vi.fn(), () => browser.clock, queueMicrotask);
    /** Every microtask waiting now, and those they queue. */
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const run = async (frames: number) => {
      for (let i = 0; i < frames; i++) {
        browser.frame();
        await settle();
      }
    };
    const nextFrame = () => new Promise<number>((resolve) => void hold.request(resolve));
    return { browser, hold, run, settle, nextFrame };
  }

  it('holds a loop that awaits each frame, lets it carry on when released, and holds it again at once', async () => {
    const { hold, run, nextFrame } = setUpPromises();
    let ran = 0;
    void (async () => {
      for (;;) {
        await nextFrame();
        ran++;
      }
    })();
    await run(ESTABLISHED);
    hold.hold();
    await run(1);
    const before = ran;
    await run(20);
    expect(ran).toBe(before);
    expect(hold.held).toBe(true);
    hold.release();
    await run(5);
    expect(ran).toBe(before + 5);
    hold.hold();
    await run(5);
    expect(ran).toBeLessThanOrEqual(before + 6);
    expect(hold.held).toBe(true);
  });

  it('holds two such loops, and a plain one, let go together and held again at once', async () => {
    const { hold, run, nextFrame } = setUpPromises();
    let ran = 0;
    const forever = async () => {
      for (;;) {
        await nextFrame();
        ran++;
      }
    };
    void forever();
    const plain = startLoop(hold);
    void forever();
    await run(ESTABLISHED);
    hold.hold();
    await run(1);
    hold.release();
    await run(2);
    hold.hold();
    await run(1);
    const before = [ran, plain.length];
    await run(5);
    expect([ran, plain.length]).toEqual(before);
  });

  it('holds an async function that hands itself to the next frame, awaits between and all', async () => {
    const { hold, run } = setUpPromises();
    let ran = 0;
    const step = async () => {
      await null;
      await Promise.resolve();
      ran++;
      hold.request(step as unknown as FrameRequestCallback);
    };
    hold.request(step as unknown as FrameRequestCallback);
    await run(ESTABLISHED);
    hold.hold();
    await run(1);
    const before = ran;
    await run(20);
    expect(ran).toBe(before);
  });

  it('runs the frame an app asks for once a finite animation it awaited is over, however the animation asked', async () => {
    const { hold, run, nextFrame } = setUpPromises();
    hold.hold();
    // Through promises: whoever awaits the whole of it comes after its own reactions.
    let steps = '';
    const promised = async () => {
      for (let i = 0; i < ESTABLISHED - 3; i++) await nextFrame();
    };
    void (async () => {
      await promised();
      await nextFrame();
      steps += 'a';
      await nextFrame();
      steps += 'b';
    })();
    await run(ESTABLISHED + 4);
    expect(steps).toBe('ab');
    // From inside its frames, settling a promise at the end, and longer than a loop's second while it could run.
    hold.release();
    const plain = () =>
      new Promise<number>((resolve) => {
        let n = 0;
        const step = (t: number) => {
          if (++n < ESTABLISHED + 10) hold.request(step);
          else resolve(t);
        };
        hold.request(step);
      });
    void (async () => {
      await plain();
      hold.hold();
      await nextFrame();
      steps += 'c';
      await nextFrame();
      steps += 'd';
    })();
    await run(ESTABLISHED + 14);
    expect(steps).toBe('abcd');
  });

  it('never holds frames each asked for by something that comes: a message, data, a timer', async () => {
    const { browser, hold, settle, nextFrame } = setUpPromises();
    hold.hold();
    let ran = 0;
    const flush = () => ran++;
    for (let i = 0; i < 3 * ESTABLISHED; i++) {
      browser.frame();
      await settle();
      hold.request(flush);
      void nextFrame();
    }
    browser.frame();
    expect(ran).toBe(3 * ESTABLISHED);
    expect(hold.held).toBe(false);
  });

  it('says what a loop changes after its await is the loop’s, before a page’s observer would hear', async () => {
    const { hold, run, nextFrame } = setUpPromises();
    const heard: string[] = [];
    hold.onFrame = (event) => heard.push(event);
    void (async () => {
      for (;;) {
        await nextFrame();
        heard.push('changed');
        queueMicrotask(() => heard.push('observer'));
      }
    })();
    await run(ESTABLISHED);
    heard.length = 0;
    await run(1);
    const changed = heard.indexOf('changed');
    expect(heard[changed + 1]).toBe('loop');
    expect(heard.indexOf('observer')).toBeGreaterThan(changed + 1);
    expect(heard).not.toContain('start');
  });
});
