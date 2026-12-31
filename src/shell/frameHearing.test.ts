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

  it('says nothing of a load that was only a change of hash, once the page says where it is', () => {
    vi.useFakeTimers();
    const silent = vi.fn();
    const hearing = new FrameHearing();
    hearing.onSilent(silent);
    hearing.heard('f1');
    hearing.loaded('f1');
    // The hash changed from the shell: the iframe fires `load`, and no hello comes, only the page's new address.
    hearing.loaded('f1');
    vi.advanceTimersByTime(300);
    hearing.alive('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS * 2);
    expect(silent).not.toHaveBeenCalled();
    // And it keeps nothing for the next load: a page that then goes quiet is still found so.
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).toHaveBeenCalledWith('f1');
    vi.useRealTimers();
  });

  it('waits for no inspector after a hash move of its own, though the page said where it is before the load', () => {
    vi.useFakeTimers();
    const silent = vi.fn();
    const hearing = new FrameHearing();
    hearing.onSilent(silent);
    hearing.heard('f1');
    hearing.loaded('f1');
    // Two hash moves sent: the page's report of the first beats the iframe's load event to the shell.
    hearing.movingWithin('f1');
    hearing.alive('f1');
    hearing.loaded('f1');
    hearing.movingWithin('f1');
    hearing.movingWithin('f1');
    hearing.loaded('f1');
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).not.toHaveBeenCalled();
    // And the load after those is expected to answer as any other.
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).toHaveBeenCalledWith('f1');
    vi.useRealTimers();
  });

  it('forgets a hash move whose load never came once a new page says hello', () => {
    vi.useFakeTimers();
    const silent = vi.fn();
    const hearing = new FrameHearing();
    hearing.onSilent(silent);
    hearing.movingWithin('f1');
    hearing.heard('f1');
    hearing.loaded('f1');
    // The new page then goes to something with no inspector.
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).toHaveBeenCalledWith('f1');
    vi.useRealTimers();
  });

  it("takes an inspector that is late as that load's, so the next load still has to answer", () => {
    vi.useFakeTimers();
    const silent = vi.fn();
    const hearing = new FrameHearing();
    hearing.onSilent(silent);
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).toHaveBeenCalledTimes(1);
    // The page was only slow: its `ready` comes after the wait ran out.
    hearing.heard('f1');
    // Then it goes to a PDF: nothing answers this load.
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(silent).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

describe('FrameHearing, deaf', () => {
  it('is deaf only once a load gave up waiting, and not for a load still waiting', () => {
    vi.useFakeTimers();
    const hearing = new FrameHearing();
    const told = vi.fn();
    hearing.subscribe(told);
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS - 1);
    expect(hearing.isDeaf('f1')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(hearing.isDeaf('f1')).toBe(true);
    expect(told).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('stops being deaf when a late hello comes or the screen loads again', () => {
    vi.useFakeTimers();
    const hearing = new FrameHearing();
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    hearing.heard('f1');
    expect(hearing.isDeaf('f1')).toBe(false);
    hearing.loaded('f1');
    vi.advanceTimersByTime(HEAR_WITHIN_MS);
    expect(hearing.isDeaf('f1')).toBe(true);
    hearing.loaded('f1');
    expect(hearing.isDeaf('f1')).toBe(false);
    vi.useRealTimers();
  });
});

describe('FrameHearing let through', () => {
  it('keeps a screen let through only until its next load', () => {
    vi.useFakeTimers();
    const hearing = new FrameHearing();
    const told = vi.fn();
    hearing.subscribe(told);
    hearing.letThrough('f1', true);
    expect(hearing.isLetThrough('f1')).toBe(true);
    hearing.letThrough('f1', false);
    expect(hearing.isLetThrough('f1')).toBe(false);
    hearing.letThrough('f1', true);
    told.mockClear();
    hearing.loaded('f1');
    expect(hearing.isLetThrough('f1')).toBe(false);
    expect(told).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
