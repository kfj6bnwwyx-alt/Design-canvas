// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECK_EVERY_MS, QUIET_MS } from './pageStir.ts';
import { Redraw } from './redraw.ts';

let clock = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setUp() {
  const state = { shown: true, moving: false };
  const draw = vi.fn(() => state.moving);
  const wake = vi.fn();
  const redraw = new Redraw({ draw, busy: () => state.shown }, wake);
  return { state, draw, wake, redraw };
}

describe('Redraw', () => {
  it('stops once what it shows stands still', () => {
    const { redraw } = setUp();
    redraw.tick();
    expect(redraw.busy()).toBe(false);
  });

  it('goes on every frame while what it shows moves, and a while after', () => {
    const { state, redraw } = setUp();
    state.moving = true;
    redraw.tick();
    expect(redraw.busy()).toBe(true);
    state.moving = false;
    clock = QUIET_MS - 1;
    redraw.tick();
    expect(redraw.busy()).toBe(true);
    clock = QUIET_MS;
    redraw.tick();
    expect(redraw.busy()).toBe(false);
  });

  it('is started again by the page scrolling, and goes on if that moved what it shows', () => {
    const { state, wake, redraw } = setUp();
    redraw.tick();
    redraw.busy();
    window.dispatchEvent(new Event('scroll'));
    expect(wake).toHaveBeenCalled();
    state.moving = true;
    redraw.tick();
    expect(redraw.busy()).toBe(true);
  });

  it('stops after one frame when the page changed without moving what it shows', async () => {
    const { wake, redraw } = setUp();
    redraw.tick();
    redraw.busy();
    document.body.append(document.createElement('p'));
    await vi.waitFor(() => expect(wake).toHaveBeenCalled());
    redraw.tick();
    expect(redraw.busy()).toBe(false);
  });

  it('notices now and then something moving that sent no event', () => {
    const { state, wake, redraw } = setUp();
    redraw.tick();
    redraw.busy();
    state.moving = true;
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(wake).toHaveBeenCalled();
    expect(redraw.busy()).toBe(true);
  });

  it('listens to nothing while nothing is shown', () => {
    const { state, draw, wake, redraw } = setUp();
    state.shown = false;
    redraw.busy();
    draw.mockClear();
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(CHECK_EVERY_MS * 4);
    expect(wake).not.toHaveBeenCalled();
    expect(draw).not.toHaveBeenCalled();
  });

  it('runs every frame for a draw that doesn’t say whether anything moved', () => {
    const redraw = new Redraw({ draw: () => undefined, busy: () => true }, vi.fn());
    redraw.tick();
    clock = 10_000;
    redraw.tick();
    expect(redraw.busy()).toBe(true);
  });

  it('tells the page of a change to the page while it shows something, so what was missing is looked for at once', async () => {
    const changed = vi.fn();
    const redraw = new Redraw({ draw: () => false, busy: () => true, changed }, vi.fn());
    redraw.busy();
    document.body.append(document.createElement('p'));
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
  });
});
