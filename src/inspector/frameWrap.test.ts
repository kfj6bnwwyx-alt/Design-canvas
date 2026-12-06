import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { LOOP_FRAMES, LOOP_MS } from './frameHold.ts';
import { type FrameControl, wrapFrames } from './frameWrap.ts';

let clock = 0;
beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => vi.restoreAllMocks());

/** A window's frames, as a browser gives them: its own errors for a bad receiver or callback, and frames run by hand. */
function fakeWindow() {
  let next = 1;
  // Kept in a plain object, so a test can take the page's Map away without breaking the fake browser.
  let waiting: Record<number, FrameRequestCallback> = {};
  const win = {
    requestAnimationFrame(this: unknown, cb: FrameRequestCallback) {
      if (this !== win) throw new TypeError('Illegal invocation');
      if (typeof cb !== 'function') throw new TypeError('The callback provided as parameter 1 is not a function.');
      const id = next++;
      waiting[id] = cb;
      return id;
    },
    cancelAnimationFrame(this: unknown, ...ids: number[]) {
      if (this !== win) throw new TypeError('Illegal invocation');
      if (ids.length === 0) throw new TypeError('1 argument required, but only 0 present.');
      delete waiting[ids[0]];
    },
    reportError: vi.fn(),
    setTimeout: ((fn: () => void) => setTimeout(fn)) as unknown as Window['setTimeout'],
  };
  const frame = () => {
    clock += 16;
    const now = waiting;
    waiting = {};
    for (const id of Object.keys(now)) now[Number(id)](clock);
  };
  return { win, frame, pending: () => Object.keys(waiting).length };
}

function wrapped() {
  const fake = fakeWindow();
  const native = { request: fake.win.requestAnimationFrame, cancel: fake.win.cancelAnimationFrame };
  const control = wrapFrames(fake.win) as FrameControl;
  return { ...fake, native, control };
}

const ESTABLISHED = Math.max(LOOP_FRAMES, Math.ceil(LOOP_MS / 16)) + 2;

/** A page replacing what the wrap could have looked up as it runs; undone by what it returns. */
function replaceBuiltIns(): () => void {
  const swaps: [object, string][] = [
    [Function.prototype, 'call'],
    [Function.prototype, 'apply'],
    [Reflect, 'apply'],
    [Map.prototype, 'get'],
    [Map.prototype, 'set'],
    [Map.prototype, 'delete'],
    [Map.prototype, 'has'],
    [Map.prototype, 'keys'],
    [Map.prototype, 'entries'],
    [Map.prototype, 'forEach'],
    [Map.prototype, Symbol.iterator as unknown as string],
    [Set.prototype, 'add'],
    [Set.prototype, 'delete'],
    [Set.prototype, 'has'],
    [Math, 'trunc'],
    [performance, 'now'],
  ];
  const saved = swaps.map(([on, name]) => [on, name, Object.getOwnPropertyDescriptor(on, name)] as const);
  for (const [on, name] of swaps) {
    Object.defineProperty(on, name, { value: () => 'hijacked', configurable: true, writable: true });
  }
  // A trap for every proxy whose handler has Object.prototype behind it.
  Object.defineProperty(Object.prototype, 'get', { value: () => 'hijacked', configurable: true, writable: true });
  return () => {
    delete (Object.prototype as Record<string, unknown>).get;
    for (const [on, name, was] of saved) {
      if (was) Object.defineProperty(on, name, was);
      else delete (on as Record<string, unknown>)[name];
    }
  };
}

describe('wrapFrames', () => {
  it('looks like the browser’s own to the page', () => {
    const { win, native } = wrapped();
    const raf = win.requestAnimationFrame;
    expect(raf).not.toBe(native.request);
    expect(raf.name).toBe('requestAnimationFrame');
    expect(raf.length).toBe(1);
    expect(Object.hasOwn(raf, 'toString')).toBe(false);
    expect(Function.prototype.toString.call(raf)).toContain('[native code]');
    expect(win.cancelAnimationFrame.name).toBe('cancelAnimationFrame');
    expect(Object.getOwnPropertyDescriptor(win, 'requestAnimationFrame')).toMatchObject({
      enumerable: true,
      writable: true,
      configurable: true,
    });
    // biome-ignore lint/suspicious/noExplicitAny: checking it can't be constructed, as the browser's can't
    expect(() => new (raf as any)(() => {})).toThrow(TypeError);
  });

  it('throws the browser’s own errors at a bad receiver or what isn’t a callback', () => {
    const { win } = wrapped();
    expect(() => win.requestAnimationFrame.call({}, () => {})).toThrow('Illegal invocation');
    expect(() => win.cancelAnimationFrame.call({}, 1)).toThrow('Illegal invocation');
    // biome-ignore lint/suspicious/noExplicitAny: a page calling it wrongly
    expect(() => win.requestAnimationFrame('nope' as any)).toThrow('parameter 1 is not a function');
    // biome-ignore lint/suspicious/noExplicitAny: a page calling it wrongly
    expect(() => (win.cancelAnimationFrame as any)()).toThrow('1 argument required');
  });

  it('holds the page’s loop, but never the inspector’s frames', () => {
    const { win, control, frame } = wrapped();
    let n = 0;
    const tick = () => {
      n++;
      win.requestAnimationFrame(tick);
    };
    win.requestAnimationFrame(tick);
    for (let i = 0; i < ESTABLISHED; i++) frame();
    const changes: boolean[] = [];
    control.onChange((held) => changes.push(held));
    control.hold();
    frame();
    const ran = n;
    const ours = vi.fn();
    control.frame(ours);
    frame();
    expect(n).toBe(ran);
    expect(ours).toHaveBeenCalledOnce();
    expect(control.held()).toBe(true);
    control.release();
    frame();
    expect(n).toBe(ran + 1);
    expect(changes).toEqual([true, false]);
  });

  it('cancels through the page’s cancelAnimationFrame', () => {
    const { win, control, frame } = wrapped();
    control.hold();
    const page = vi.fn();
    const id = win.requestAnimationFrame(page);
    win.cancelAnimationFrame(id);
    frame();
    expect(page).not.toHaveBeenCalled();
  });

  it('reports a released callback’s error as the browser would', () => {
    const { win, control, frame } = wrapped();
    const error = new Error('page bug');
    let n = 0;
    const tick = () => {
      n++;
      win.requestAnimationFrame(tick);
      if (n === ESTABLISHED + 1) throw error;
    };
    win.requestAnimationFrame(tick);
    for (let i = 0; i < ESTABLISHED; i++) frame();
    control.hold();
    frame();
    control.release();
    frame();
    expect(win.reportError).toHaveBeenCalledWith(error);
  });

  it('keeps holding and running frames when the page replaces built-ins the wrap could have looked up', () => {
    // A clock of plain code: the spy's own calls would go through the built-ins taken away below.
    vi.restoreAllMocks();
    const realNow = Object.getOwnPropertyDescriptor(performance, 'now');
    Object.defineProperty(performance, 'now', { value: () => clock, configurable: true, writable: true });
    onTestFinished(() => {
      if (realNow) Object.defineProperty(performance, 'now', realNow);
      else delete (performance as unknown as Record<string, unknown>).now;
    });
    const { win, control, frame } = wrapped();
    let n = 0;
    const tick = () => {
      n++;
      win.requestAnimationFrame(tick);
    };
    // A callback with a `call` of its own.
    tick.call = () => 'hijacked';
    const restore = replaceBuiltIns();
    let held: boolean;
    let ranWhileHeld: number;
    let ranAfter: number;
    let name: string;
    try {
      name = win.requestAnimationFrame.name;
      win.requestAnimationFrame(tick);
      for (let i = 0; i < ESTABLISHED; i++) frame();
      control.hold();
      frame();
      ranWhileHeld = n;
      frame();
      held = control.held();
      control.release();
      frame();
      ranAfter = n;
    } finally {
      restore();
    }
    expect(name).toBe('requestAnimationFrame');
    expect(ranWhileHeld).toBeGreaterThan(ESTABLISHED - 2);
    expect(held).toBe(true);
    expect(ranAfter).toBe(ranWhileHeld + 1);
  });

  it('tells the inspector of the page’s frames', () => {
    const { win, control, frame } = wrapped();
    const heard: string[] = [];
    control.onFrame((event) => heard.push(event));
    win.requestAnimationFrame(() => {});
    frame();
    expect(heard).toEqual(['start', 'enter', 'other']);
  });

  it('leaves a window with no frames alone', () => {
    expect(wrapFrames({ setTimeout } as never)).toBeNull();
  });
});
