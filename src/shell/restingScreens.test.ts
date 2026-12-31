import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { needsLivePage, RestingScreens, WAKE_GRACE } from './restingScreens.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('resting screens', () => {
  it('puts screens to rest and tells those listening, once for a change', () => {
    const r = new RestingScreens();
    const heard = vi.fn();
    r.subscribe(heard);
    r.rest(['a', 'b']);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(r.isResting('a')).toBe(true);
    expect(r.all()).toEqual({ a: 'resting', b: 'resting' });
    r.rest(['a']);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('shows the same object until something changes, so a render can compare it', () => {
    const r = new RestingScreens();
    r.rest(['a']);
    const first = r.all();
    r.rest(['a']);
    expect(r.all()).toBe(first);
  });

  it('wakes a screen under its snapshot, which stays until the page says it is ready', () => {
    const r = new RestingScreens();
    r.rest(['a']);
    r.wake('a');
    expect(r.state('a')).toBe('waking');
    expect(r.isResting('a')).toBe(false);
    expect(r.showsSnapshot('a')).toBe(true);
    r.pageLoaded('a');
    expect(r.state('a')).toBeUndefined();
    expect(r.showsSnapshot('a')).toBe(false);
  });

  it('remembers when a screen was woken, as use of it', () => {
    let now = 5000;
    const r = new RestingScreens(() => now);
    r.rest(['a']);
    expect(r.wokeAt('a')).toBeNull();
    now = 7000;
    r.wake('a');
    expect(r.wokeAt('a')).toBe(7000);
    r.forget('a');
    expect(r.wokeAt('a')).toBeNull();
  });

  it('wakes only a resting screen', () => {
    const r = new RestingScreens();
    r.wake('live');
    expect(r.state('live')).toBeUndefined();
    r.rest(['a']);
    r.wake('a');
    r.wake('a');
    expect(r.state('a')).toBe('waking');
  });

  it('takes a screen waking for live when its page never answers', () => {
    const r = new RestingScreens();
    r.rest(['a']);
    r.wake('a');
    vi.advanceTimersByTime(WAKE_GRACE - 1);
    expect(r.state('a')).toBe('waking');
    vi.advanceTimersByTime(1);
    expect(r.state('a')).toBeUndefined();
  });

  it('says which screens it put to rest, none of those left live', () => {
    const r = new RestingScreens();
    expect(r.rest(['a', 'b'])).toEqual(['a', 'b']);
    // Already resting: not newly gone.
    expect(r.rest(['a', 'c'])).toEqual(['c']);
    r.setOff(true);
    // Kept live, the plan's choice changes nothing, so nothing is gone.
    expect(r.rest(['d'])).toEqual([]);
    expect(r.showsSnapshot('d')).toBe(false);
  });

  it('puts nothing to rest while turned off, and brings back what was resting', () => {
    const r = new RestingScreens();
    r.rest(['a']);
    r.setOff(true);
    expect(r.state('a')).toBe('waking');
    r.rest(['b']);
    expect(r.state('b')).toBeUndefined();
    r.setOff(false);
    r.rest(['b']);
    expect(r.isResting('b')).toBe(true);
  });

  it('remembers when each page loaded, and clears what Interact touched', () => {
    let now = 1000;
    const r = new RestingScreens(() => now);
    expect(r.loadedAt('a')).toBeNull();
    r.touched('a');
    expect(r.isTouched('a')).toBe(true);
    now = 2000;
    r.pageLoaded('a');
    expect(r.loadedAt('a')).toBe(2000);
    expect(r.isTouched('a')).toBe(false);
  });

  it('wakes a screen for someone waiting, and tells them once its page is live', async () => {
    const r = new RestingScreens();
    r.rest(['a']);
    let live = false;
    const waiting = r.whenLive('a').then(() => {
      live = true;
    });
    await Promise.resolve();
    expect(r.state('a')).toBe('waking');
    expect(live).toBe(false);
    r.pageLoaded('a');
    await waiting;
    expect(live).toBe(true);
  });

  it('has nothing to wait for on a live screen', async () => {
    const r = new RestingScreens();
    await expect(r.whenLive('a')).resolves.toBeUndefined();
  });

  it('keeps what was said to a resting page, in order, up to a limit, and gives it once', () => {
    const r = new RestingScreens();
    r.queue('a', { type: 'reset' });
    r.queue('a', { type: 'select', id: 'x' });
    expect(r.take('a')).toEqual([{ type: 'reset' }, { type: 'select', id: 'x' }]);
    expect(r.take('a')).toEqual([]);
    for (let i = 0; i < 30; i++) r.queue('a', { type: 'select', id: String(i) });
    const kept = r.take('a');
    expect(kept).toHaveLength(20);
    expect(kept[19]).toEqual({ type: 'select', id: '29' });
  });

  it('lets go of a screen taken off the board, and tells those waiting for it', async () => {
    const r = new RestingScreens();
    r.rest(['a']);
    const waiting = r.whenLive('a');
    r.forget('a');
    await waiting;
    expect(r.state('a')).toBeUndefined();
    expect(r.loadedAt('a')).toBeNull();
  });
});

describe('what needs a live page', () => {
  it('what reads or changes the page', () => {
    for (const msg of [
      { type: 'set-style' },
      { type: 'reset' },
      { type: 'measure' },
      { type: 'select', id: 'x' },
      { type: 'describe', requestId: 'd1', selector: 'h1' },
      { type: 'describe-at', requestId: 'd2', x: 1, y: 2 },
      { type: 'working' },
      { type: 'probe-classes' },
    ] as unknown as Parameters<typeof needsLivePage>[0][])
      expect(needsLivePage(msg), msg.type).toBe(true);
  });

  it('read-tree needs the live page', () => {
    expect(needsLivePage({ type: 'read-matches', requestId: 'm1' })).toBe(true);
    expect(needsLivePage({ type: 'read-tree', requestId: 't1', ask: { open: [] } })).toBe(true);
    // Pointing at a resting screen, or following it, mustn't wake it.
    expect(needsLivePage({ type: 'point-to', id: 'e1' })).toBe(false);
    expect(needsLivePage({ type: 'follow-tree', on: true })).toBe(false);
  });

  it('not what the page is told again when it loads', () => {
    for (const msg of [
      { type: 'set-mode', mode: 'inspect' },
      { type: 'set-focus', focused: true },
      { type: 'fit-height' },
      { type: 'deselect' },
      { type: 'board-wheel' },
    ] as unknown as Parameters<typeof needsLivePage>[0][])
      expect(needsLivePage(msg), msg.type).toBe(false);
  });
});

describe('code changed under live screens', () => {
  it('is noted when a live page that was not used loads again, not for a first load, a wake or a page someone used', () => {
    let now = 1000;
    const r = new RestingScreens(() => now);
    r.pageLoaded('a');
    expect(r.staleSince()).toBeNull();
    r.rest(['b']);
    r.wake('b', true);
    r.pageLoaded('b');
    expect(r.staleSince()).toBeNull();
    r.touched('a');
    now = 2000;
    r.pageLoaded('a');
    expect(r.staleSince()).toBeNull();
    now = 3000;
    r.pageLoaded('a');
    expect(r.staleSince()).toBe(3000);
  });

  it('does not count a wake only for a new snapshot as use of the screen', () => {
    let now = 5000;
    const r = new RestingScreens(() => now);
    r.rest(['a']);
    now = 7000;
    r.wake('a', true);
    expect(r.state('a')).toBe('waking');
    expect(r.wokeAt('a')).toBeNull();
  });
});
