// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followFrameResizes, reportNavigation, whenParsed } from './wiring.ts';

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
});
