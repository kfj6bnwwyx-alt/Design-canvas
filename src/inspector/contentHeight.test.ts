// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATE_LOOKS, watchContentHeight } from './contentHeight.ts';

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

  it('says when a layer is open, which the page itself has no height for', async () => {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    const report = vi.fn();
    watchContentHeight(report);
    // A modal added to the page: nothing resizes, so only the change to the page says so.
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    dialog.getBoundingClientRect = () => ({ width: 300, height: 400 }) as DOMRect;
    document.body.append(dialog);
    await vi.advanceTimersByTimeAsync(400);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0][2]).toBe(true);
    // And when it goes.
    dialog.remove();
    await vi.advanceTimersByTimeAsync(400);
    expect(report).toHaveBeenCalledTimes(2);
    expect(report.mock.calls[1][2]).toBe(false);
  });

  it('is not woken again and again by a page that changes all the time', async () => {
    document.body.innerHTML = '<div id="d" style="height:10px"></div>';
    const report = vi.fn();
    watchContentHeight(report);
    const box = document.getElementById('d') as HTMLElement;
    for (let i = 0; i < 20; i++) {
      box.setAttribute('class', `c${i}`);
      await vi.advanceTimersByTimeAsync(30);
    }
    // The first look says what the page is; nothing it reports changed after that, so nothing more is said.
    expect(report).toHaveBeenCalledTimes(1);
  });
});
