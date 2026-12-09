import { describe, expect, it, vi } from 'vitest';
import { FrameHearing, HEAR_WITHIN_MS } from './frameHearing.ts';

describe('FrameHearing', () => {
  it('says a screen is silent when what it loaded never answers', () => {
    vi.useFakeTimers();
    const silent = vi.fn();
    const hearing = new FrameHearing();
    hearing.onSilent(silent);
    hearing.heard('f1');
    // The page navigates itself to a text file: the frame loads, and no inspector says hello.
    hearing.loaded('f1');
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).toHaveBeenCalledWith('f1');
    vi.useRealTimers();
  });

  it('says nothing of a page whose inspector answered for this load, before the load or just after', () => {
    vi.useFakeTimers();
    const silent = vi.fn();
    const hearing = new FrameHearing();
    hearing.onSilent(silent);
    hearing.heard('f1');
    hearing.loaded('f1');
    hearing.loaded('f2');
    vi.advanceTimersByTime(HEAR_WITHIN_MS / 2);
    hearing.heard('f2');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
