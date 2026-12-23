import { describe, expect, it, vi } from 'vitest';
import { wrapTimers } from './timerWrap.ts';

/** A window's timers, as a browser gives them: its own errors for a bad receiver, and timers run by hand. */
function fakeWindow() {
  let next = 1;
  const waiting: Record<number, { fn: unknown; args: unknown[]; every: boolean }> = {};
  const win = {
    setTimeout(this: unknown, fn: unknown, _ms?: number, ...args: unknown[]) {
      if (this !== win) throw new TypeError('Illegal invocation');
      const id = next++;
      waiting[id] = { fn, args, every: false };
      return id;
    },
    setInterval(this: unknown, fn: unknown, _ms?: number, ...args: unknown[]) {
      if (this !== win) throw new TypeError('Illegal invocation');
      const id = next++;
      waiting[id] = { fn, args, every: true };
      return id;
    },
    clearTimeout(this: unknown, id: number) {
      delete waiting[id];
    },
    clearInterval(this: unknown, id: number) {
      delete waiting[id];
    },
  };
  /** Run every timer that's due, as the browser calls them: on the window, with their arguments. */
  const tick = () => {
    for (const id of Object.keys(waiting)) {
      const timer = waiting[Number(id)];
      if (!timer.every) delete waiting[Number(id)];
      if (typeof timer.fn === 'function') timer.fn.apply(win, timer.args);
    }
  };
  return { win, tick, waiting };
}

/** Once a task and every microtask after it are done. */
const afterTask = () => new Promise((r) => setTimeout(r, 0));

function wrapped(inLoop = () => false) {
  const fake = fakeWindow();
  const native = { setTimeout: fake.win.setTimeout, setInterval: fake.win.setInterval };
  const heard = { inLoop: false, timerRan: vi.fn(), carried: <F>(fn: F) => fn };
  Object.defineProperty(heard, 'inLoop', { get: inLoop });
  const own = wrapTimers(fake.win as never, heard);
  return { ...fake, native, heard, own };
}

describe('wrapTimers', () => {
  it('looks like the browser’s own to the page', () => {
    const { win, native } = wrapped();
    expect(win.setTimeout).not.toBe(native.setTimeout);
    expect(win.setTimeout.name).toBe('setTimeout');
    expect(win.setTimeout.length).toBe(native.setTimeout.length);
    expect(Object.hasOwn(win.setTimeout, 'toString')).toBe(false);
    expect(Function.prototype.toString.call(win.setTimeout)).toContain('[native code]');
    expect(() => win.setTimeout.call({}, () => {})).toThrow('Illegal invocation');
  });

  it('runs a page’s timer as the browser would, with its `this`, arguments and id, and says it ran', () => {
    const { win, tick, heard } = wrapped();
    let self: unknown;
    const got: unknown[] = [];
    const id = win.setTimeout(
      function (this: unknown, ...args: unknown[]) {
        self = this;
        got.push(...args);
      },
      10,
      'a',
      2,
    );
    expect(id).toBe(1);
    tick();
    expect(self).toBe(win);
    expect(got).toEqual(['a', 2]);
    expect(heard.timerRan).toHaveBeenCalledOnce();
  });

  it('clears by the id the page was given', () => {
    const { win, tick } = wrapped();
    const once = vi.fn();
    win.clearTimeout(win.setTimeout(once));
    tick();
    expect(once).not.toHaveBeenCalled();
  });

  it('leaves `setInterval` as the browser’s own: a tick is never news by itself', () => {
    const { win, tick, heard, native } = wrapped();
    expect(win.setInterval).toBe(native.setInterval);
    const every = vi.fn();
    win.setInterval(every, 1000);
    tick();
    tick();
    expect(every).toHaveBeenCalledTimes(2);
    expect(heard.timerRan).not.toHaveBeenCalled();
  });

  it('gives each round of a poll the same key, however it re-arms', async () => {
    const { win, tick, heard } = wrapped();
    function same() {
      win.setTimeout(same, 2500);
    }
    win.setTimeout(same, 2500);
    const fresh = () => {
      win.setTimeout(() => fresh(), 5000);
    };
    win.setTimeout(() => fresh(), 5000);
    (async () => {
      for (let round = 0; round < 4; round++) await new Promise((r) => win.setTimeout(r, 1000));
    })();
    for (let round = 0; round < 3; round++) {
      tick();
      await afterTask();
    }
    const keys = heard.timerRan.mock.calls.map(([key]) => key as string);
    expect(keys).toHaveLength(9);
    // Each style's three rounds share one key, and the three styles have three.
    expect(new Set(keys).size).toBe(3);
    expect(keys.slice(0, 3)).toEqual(keys.slice(3, 6));
    expect(keys.slice(3, 6)).toEqual(keys.slice(6, 9));
  });

  it('gives what a round sets with another delay a key of its own, and timers set elsewhere their code’s', async () => {
    const { win, tick, heard, waiting } = wrapped();
    const poll = () => {
      win.setTimeout(poll, 2500);
      win.setTimeout(() => {}, 4000);
    };
    win.setTimeout(poll, 2500);
    tick();
    await afterTask();
    tick();
    const [pollKey, hideKey] = heard.timerRan.mock.calls.slice(1).map(([key]) => key);
    expect(heard.timerRan).toHaveBeenNthCalledWith(1, pollKey);
    expect(hideKey).not.toBe(pollKey);

    // Out of any timer, closures made by the same code share a key; other code has its own.
    await afterTask();
    for (const id of Object.keys(waiting)) delete waiting[Number(id)];
    heard.timerRan.mockClear();
    const make = () => () => {};
    win.setTimeout(make(), 100);
    win.setTimeout(make(), 100);
    win.setTimeout(() => 'other', 100);
    tick();
    const [a, b, c] = heard.timerRan.mock.calls.map(([key]) => key);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
    expect(a).not.toBe(pollKey);
  });

  it('says nothing of a timer a loop’s own frame set, nor of code given as a string', () => {
    let inLoop = true;
    const { win, tick, heard } = wrapped(() => inLoop);
    const fn = vi.fn();
    win.setTimeout(fn);
    inLoop = false;
    win.setTimeout('void 0');
    tick();
    expect(fn).toHaveBeenCalledOnce();
    expect(heard.timerRan).not.toHaveBeenCalled();
  });

  it('lets what a timer throws go on as the browser’s, and still says it ran', () => {
    const { win, tick, heard } = wrapped();
    win.setTimeout(() => {
      throw new Error('page bug');
    });
    expect(tick).toThrow('page bug');
    expect(heard.timerRan).toHaveBeenCalledOnce();
  });

  it('gives the inspector the browser’s own timers, which say nothing', () => {
    const { tick, heard, own, waiting } = wrapped();
    const fn = vi.fn();
    const id = own?.setTimeout(fn, 5);
    expect(waiting[id as number].fn).toBe(fn);
    own?.clearTimeout(id as number);
    own?.setInterval(fn, 5);
    tick();
    expect(fn).toHaveBeenCalledOnce();
    expect(heard.timerRan).not.toHaveBeenCalled();
  });
});
