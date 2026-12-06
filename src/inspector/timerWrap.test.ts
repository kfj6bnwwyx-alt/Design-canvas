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

function wrapped(inLoop = () => false) {
  const fake = fakeWindow();
  const native = { setTimeout: fake.win.setTimeout, setInterval: fake.win.setInterval };
  const heard = { inLoop: false, timerRan: vi.fn() };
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

  it('says which function a timer ran, so one that re-arms itself can be told apart', () => {
    const { win, tick, heard } = wrapped();
    const poll = () => {
      win.setTimeout(poll, 1000);
    };
    win.setTimeout(poll, 1000);
    tick();
    tick();
    expect(heard.timerRan).toHaveBeenNthCalledWith(1, poll);
    expect(heard.timerRan).toHaveBeenNthCalledWith(2, poll);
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
