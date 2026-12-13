// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECK_EVERY_MS, PageStir, QUIET_MS } from './pageStir.ts';

let clock = 0;
beforeEach(() => {
  vi.useFakeTimers();
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  document.body.innerHTML = '<main><p>Text</p></main>';
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setUp() {
  const wake = vi.fn();
  const check = vi.fn(() => false);
  const stir = new PageStir(wake, check);
  return { wake, check, stir };
}

describe('PageStir', () => {
  it('wakes the loop for a frame when the page scrolls or resizes', () => {
    const { wake, stir } = setUp();
    stir.watch(true);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(wake).toHaveBeenCalledTimes(2);
    // Only measuring says whether anything moved.
    expect(stir.moving).toBe(false);
  });

  it('says the page changed for a change to the page, never for one to the inspector’s own elements', async () => {
    const wake = vi.fn();
    const changed = vi.fn();
    const stir = new PageStir(wake, () => false, changed);
    stir.watch(true);
    document.body.append(document.createElement('canvas-inspector-overlay'));
    await Promise.resolve();
    expect(changed).not.toHaveBeenCalled();
    document.querySelector('p')?.append('more');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    stir.watch(false);
  });

  it('keeps it measuring for a while once something moves, or starts to', () => {
    const { wake, stir } = setUp();
    stir.watch(true);
    document.body.dispatchEvent(new Event('transitionrun', { bubbles: true }));
    expect(wake).toHaveBeenCalledOnce();
    expect(stir.moving).toBe(true);
    clock = QUIET_MS - 1;
    expect(stir.moving).toBe(true);
    clock = QUIET_MS;
    expect(stir.moving).toBe(false);
  });

  it('hears a scroll inside the page and a transition starting', () => {
    const { wake, stir } = setUp();
    stir.watch(true);
    document.querySelector('p')?.dispatchEvent(new Event('scroll'));
    document.querySelector('p')?.dispatchEvent(new Event('transitionrun', { bubbles: true }));
    expect(wake).toHaveBeenCalledTimes(2);
  });

  it('hears the page changing', async () => {
    const { wake, stir } = setUp();
    stir.watch(true);
    document.querySelector('p')?.setAttribute('style', 'margin-top: 40px');
    await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  });

  it('doesn’t hear the inspector’s own marks change', async () => {
    const { wake, stir } = setUp();
    stir.watch(true);
    const ours = document.createElement('canvas-inspector-overlay');
    document.documentElement.appendChild(ours);
    ours.toggleAttribute('data-working', true);
    document.querySelector('p')?.setAttribute('class', 'later');
    await vi.waitFor(() => expect(wake).toHaveBeenCalledOnce());
    wake.mockClear();
    ours.toggleAttribute('data-working', false);
    await Promise.resolve();
    await new Promise((r) => queueMicrotask(() => r(null)));
    expect(wake).not.toHaveBeenCalled();
  });

  it('checks now and then for what makes no event, and keeps going if it moved', () => {
    const { wake, check, stir } = setUp();
    stir.watch(true);
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(check).toHaveBeenCalledOnce();
    expect(stir.moving).toBe(false);
    check.mockReturnValue(true);
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(stir.moving).toBe(true);
    expect(wake).toHaveBeenCalledOnce();
  });

  it('a change measured counts as the page moving', () => {
    const { stir } = setUp();
    stir.watch(true);
    stir.poke();
    expect(stir.moving).toBe(true);
  });

  it('stops listening when there is nothing to follow', () => {
    const { wake, check, stir } = setUp();
    stir.watch(true);
    stir.watch(false);
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(CHECK_EVERY_MS * 4);
    expect(wake).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
  });
});
