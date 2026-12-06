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
});
