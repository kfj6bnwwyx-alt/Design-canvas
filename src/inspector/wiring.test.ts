// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followFrameResizes, pageScriptsHaveRun, reportNavigation, whenParsed } from './wiring.ts';

const happyDOM = (globalThis as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('followFrameResizes', () => {
  it('runs a step on every resize and settles once it stops', () => {
    const step = vi.fn();
    const settled = vi.fn();
    followFrameResizes(step, settled);
    for (let i = 0; i < 3; i++) {
      window.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(20);
    }
    expect(step).toHaveBeenCalledTimes(3);
    expect(settled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(settled).toHaveBeenCalledOnce();
  });
});

describe('reportNavigation', () => {
  it('tells of a new address once', () => {
    happyDOM.setURL('http://localhost:4420/a');
    const send = vi.fn();
    const after = vi.fn();
    reportNavigation(send, after);
    vi.advanceTimersByTime(1000);
    expect(send).not.toHaveBeenCalled();
    happyDOM.setURL('http://localhost:4420/b');
    vi.advanceTimersByTime(1000);
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'navigated', url: 'http://localhost:4420/b', title: '' });
    expect(after).toHaveBeenCalledOnce();
  });
});

describe('whenParsed', () => {
  it('runs at once in a parsed document', () => {
    const fn = vi.fn();
    whenParsed(fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('waits for DOMContentLoaded while the page’s deferred scripts have still to run', () => {
    const fn = vi.fn();
    whenParsed(fn, () => false);
    expect(fn).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(fn).toHaveBeenCalledOnce();
  });
});

describe('pageScriptsHaveRun', () => {
  const readyState = (state: DocumentReadyState) => vi.spyOn(document, 'readyState', 'get').mockReturnValue(state);
  const navigation = (domContentLoadedEventStart: number) =>
    vi
      .spyOn(performance, 'getEntriesByType')
      .mockReturnValue([{ domContentLoadedEventStart } as PerformanceNavigationTiming]);
  afterEach(() => vi.restoreAllMocks());

  it('is false while parsing, true once the page has loaded', () => {
    readyState('loading');
    expect(pageScriptsHaveRun()).toBe(false);
    readyState('complete');
    expect(pageScriptsHaveRun()).toBe(true);
  });

  it('is false in the `interactive` stretch the deferred scripts run in, true once DOMContentLoaded has begun', () => {
    readyState('interactive');
    navigation(0);
    expect(pageScriptsHaveRun()).toBe(false);
    navigation(512);
    expect(pageScriptsHaveRun()).toBe(true);
  });

  it('takes a page with no navigation timing as ready', () => {
    readyState('interactive');
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([]);
    expect(pageScriptsHaveRun()).toBe(true);
  });
});
