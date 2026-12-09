// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATE_LOOKS, watchContentHeight } from './contentHeight.ts';
import { LAYER_DELAY } from './pageLayer.ts';

class NoObserver {
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', NoObserver);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('watchContentHeight', () => {
  it('looks again later by itself, so a page the browser never tells it about is still measured', () => {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    const report = vi.fn();
    watchContentHeight(report);
    expect(report).not.toHaveBeenCalled();
    // The page grows while the observer is silent (an out-of-view cross-origin frame).
    const box = document.getElementById('d') as HTMLElement;
    box.getBoundingClientRect = () => ({ bottom: 1658 }) as DOMRect;
    vi.advanceTimersByTime(LATE_LOOKS[0] + 200);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0][0]).toBe(1658);
    // Nothing changed since: the later looks say nothing.
    vi.advanceTimersByTime(LATE_LOOKS[LATE_LOOKS.length - 1] + 200);
    expect(report).toHaveBeenCalledTimes(1);
  });

  /** A page opening a layer at once: the page it was started on is quiet, then `open` goes up. */
  async function opened(grown: (report: ReturnType<typeof vi.fn>, opened: number) => Promise<void>, into = 0) {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    const report = vi.fn();
    let open = false;
    watchContentHeight(report, () => open, Date.now);
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    report.mockClear();
    await vi.advanceTimersByTimeAsync(1000 + into);
    open = true;
    const at = Date.now();
    document.body.append(document.createElement('dialog'));
    await grown(report, at);
    return { report, close: () => (open = false) };
  }
  const layerCalls = (report: ReturnType<typeof vi.fn>) => report.mock.calls.filter((c) => c[2] === true);

  it('says when a layer is open, which the page itself has no height for, once it has stayed 0.4 s', async () => {
    const { report, close } = await opened(async (r) => {
      await vi.advanceTimersByTimeAsync(300);
      expect(layerCalls(r)).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(layerCalls(report)).toHaveLength(1);
    // And at once when it goes: the next look says so.
    close();
    document.body.append(document.createElement('p'));
    await vi.advanceTimersByTimeAsync(10);
    expect(report.mock.calls[report.mock.calls.length - 1][2]).toBe(false);
  });

  it.each([0, 300, 600, 900])(
    'decides by the clock and one timer: where timers run once a second, opened %i ms into one it is grown by 1.4 s',
    async (into) => {
      // The clock starts on a tick, so where in a tick the layer opens does not depend on when the test runs.
      vi.setSystemTime(0);
      // A timer set from now on runs at the first tick of a once-a-second clock after its time.
      const real = globalThis.setTimeout;
      vi.stubGlobal('setTimeout', (fn: () => void, ms = 0) => {
        const due = Math.ceil((Date.now() + ms) / 1000) * 1000;
        return real(fn, due - Date.now());
      });
      const { report } = await opened(async () => {
        await vi.advanceTimersByTimeAsync(1400);
      }, into);
      expect(layerCalls(report)).toHaveLength(1);
    },
  );

  it('is not grown by a layer that is there for a moment, such as a loading overlay on a route change', async () => {
    const { report, close } = await opened(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    close();
    document.body.append(document.createElement('div'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(layerCalls(report)).toHaveLength(0);
  });

  it('reports a layer that has stayed at any look after the 0.4 s, if its own timer has not run', async () => {
    const real = globalThis.setTimeout;
    // Timers that never get to run before the page's next change.
    vi.stubGlobal('setTimeout', (fn: () => void, ms = 0) => real(fn, ms + 60_000));
    const { report } = await opened(async () => {});
    expect(layerCalls(report)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    document.body.append(document.createElement('dialog'));
    await vi.advanceTimersByTimeAsync(0);
    expect(layerCalls(report)).toHaveLength(1);
  });

  it('looks at once when something that can open a layer happens, then at most once in 250 ms', async () => {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    let looks = 0;
    watchContentHeight(
      vi.fn(),
      () => {
        looks++;
        return false;
      },
      Date.now,
    );
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    const before = looks;
    await vi.advanceTimersByTimeAsync(300);
    document.body.append(document.createElement('p'));
    await vi.advanceTimersByTimeAsync(0);
    expect(looks).toBe(before + 1);
    for (let i = 0; i < 5; i++) document.body.append(document.createElement('p'));
    await vi.advanceTimersByTimeAsync(100);
    expect(looks).toBe(before + 1);
    await vi.advanceTimersByTimeAsync(250);
    expect(looks).toBe(before + 2);
  });

  it.each([
    ['a popover opened by its button', 'toggle'],
    ['a dialog closed', 'close'],
    ['a dialog cancelled', 'cancel'],
    ['a transition ended', 'transitionend'],
  ])('looks when %s, though no attribute changes', async (_, type) => {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    let looks = 0;
    watchContentHeight(
      vi.fn(),
      () => {
        looks++;
        return false;
      },
      Date.now,
    );
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    const before = looks;
    await vi.advanceTimersByTimeAsync(300);
    // These don't bubble: heard in the capture phase, from the element they happen to.
    (document.getElementById('d') as Element).dispatchEvent(new Event(type));
    await vi.advanceTimersByTimeAsync(0);
    expect(looks).toBe(before + 1);
  });

  it('follows what happens in an open shadow root: a change, and the events', async () => {
    document.body.innerHTML = '<x-modal id="host"></x-modal>';
    const root = (document.getElementById('host') as HTMLElement).attachShadow({ mode: 'open' });
    let looks = 0;
    watchContentHeight(
      vi.fn(),
      () => {
        looks++;
        return false;
      },
      Date.now,
    );
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    const before = looks;
    await vi.advanceTimersByTimeAsync(300);
    root.append(document.createElement('div'));
    await vi.advanceTimersByTimeAsync(0);
    expect(looks).toBe(before + 1);
    await vi.advanceTimersByTimeAsync(300);
    root.append(document.createElement('div'));
    await vi.advanceTimersByTimeAsync(0);
    expect(looks).toBe(before + 2);
    await vi.advanceTimersByTimeAsync(300);
    (root.firstChild as Element).dispatchEvent(new Event('toggle'));
    await vi.advanceTimersByTimeAsync(0);
    expect(looks).toBe(before + 3);
  });

  it('is not woken again and again by a page that changes all the time', async () => {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    const report = vi.fn();
    watchContentHeight(report, () => false);
    const box = document.getElementById('d') as HTMLElement;
    for (let i = 0; i < 20; i++) {
      box.setAttribute('class', `c${i}`);
      await vi.advanceTimersByTimeAsync(30);
    }
    // A look for a layer says nothing of the height before the page has settled; the first that does says what the page is, and nothing changed after that.
    expect(report).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    expect(report).toHaveBeenCalledTimes(1);
  });

  /** A page whose observer tells of each change, with a content height `now()` says. */
  function restless(report: (height: number) => void) {
    let fire: () => void = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          fire = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    const box = document.getElementById('d') as HTMLElement;
    let height = 300;
    box.getBoundingClientRect = () => ({ bottom: height }) as DOMRect;
    watchContentHeight(
      (h) => report(h),
      () => false,
    );
    return {
      change: (to: number) => {
        height = to;
        fire();
      },
    };
  }

  it('measures a page whose layout changes more often than the settle time, about once a second', async () => {
    const report = vi.fn();
    const { change } = restless(report);
    for (let i = 1; i <= 30; i++) {
      change(300 + i);
      await vi.advanceTimersByTimeAsync(100);
    }
    // Three seconds of a change every 100 ms: it was measured along the way, not only once it stopped.
    expect(report.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(report.mock.calls[0][0]).toBeLessThanOrEqual(300 + 12);
  });

  it('measures a page that has stopped changing once, after the settle time, and not in the middle of a burst', async () => {
    const report = vi.fn();
    const { change } = restless(report);
    change(400);
    await vi.advanceTimersByTimeAsync(100);
    change(500);
    await vi.advanceTimersByTimeAsync(100);
    expect(report).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0][0]).toBe(500);
  });

  it('says a height with the window height it was measured at, also when it is said again for a layer', async () => {
    const report = vi.fn();
    let open = false;
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    (document.getElementById('d') as HTMLElement).getBoundingClientRect = () => ({ bottom: 700 }) as DOMRect;
    const win = window as unknown as { innerHeight: number };
    win.innerHeight = 800;
    watchContentHeight(report, () => open, Date.now);
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    expect(report).toHaveBeenLastCalledWith(700, 800, false, true);
    // The window is resized, and the page hasn't answered yet when a dialog opens and is looked at.
    win.innerHeight = 1100;
    open = true;
    document.body.append(document.createElement('dialog'));
    await vi.advanceTimersByTimeAsync(LAYER_DELAY + 100);
    const said = report.mock.calls[report.mock.calls.length - 1];
    expect(said).toEqual([700, 800, true, true]);
  });

  it('says whether the page has drawn a frame since its window changed, and says so again when it has', async () => {
    const report = vi.fn();
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    (document.getElementById('d') as HTMLElement).getBoundingClientRect = () => ({ bottom: 700 }) as DOMRect;
    const win = window as unknown as { innerHeight: number };
    win.innerHeight = 800;
    // A frame out of view draws none: its animation frames are held back by the browser.
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => frames.push(fn));
    watchContentHeight(report);
    await vi.advanceTimersByTimeAsync(LATE_LOOKS[0] + 200);
    report.mockClear();
    win.innerHeight = 928;
    window.dispatchEvent(new Event('resize'));
    await vi.advanceTimersByTimeAsync(400);
    expect(report).toHaveBeenLastCalledWith(700, 928, false, false);
    for (const fn of frames.splice(0)) fn(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(report).toHaveBeenLastCalledWith(700, 928, false, true);
    raf.mockRestore();
  });
});
