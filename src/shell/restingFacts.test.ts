// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boxInView, HOVER_WAKE, restTimes, ScreenHover, screenOfTarget } from './restingFacts.ts';

const stage = { width: 1000, height: 800 };
const box = { x: 0, y: 0, width: 400, height: 300 };

describe('whether a screen is in view', () => {
  it('is when any of it is on the stage', () => {
    expect(boxInView(box, { x: 0, y: 0, z: 1 }, stage)).toBe(true);
    expect(boxInView(box, { x: 900, y: 700, z: 1 }, stage)).toBe(true);
    expect(boxInView(box, { x: -399, y: -299, z: 1 }, stage)).toBe(true);
  });
  it('is not when it is wholly off to one side', () => {
    expect(boxInView(box, { x: 1000, y: 0, z: 1 }, stage)).toBe(false);
    expect(boxInView(box, { x: 0, y: 800, z: 1 }, stage)).toBe(false);
    expect(boxInView(box, { x: -400, y: 0, z: 1 }, stage)).toBe(false);
    expect(boxInView(box, { x: 0, y: -300, z: 1 }, stage)).toBe(false);
  });
  it('goes by the zoom', () => {
    expect(boxInView({ x: 1500, y: 0, width: 400, height: 300 }, { x: 0, y: 0, z: 1 }, stage)).toBe(false);
    expect(boxInView({ x: 1500, y: 0, width: 400, height: 300 }, { x: 0, y: 0, z: 0.5 }, stage)).toBe(true);
  });
});

describe('the screen an event is in', () => {
  it('finds it from anything inside it', () => {
    document.body.innerHTML = '<div data-canvas-item="frame:f_1"><div class="label"><span id="in"></span></div></div>';
    expect(screenOfTarget(document.getElementById('in'))).toBe('f_1');
  });
  it('finds none on anything else on the board, or off it', () => {
    document.body.innerHTML = '<div data-canvas-item="note:n_1"><span id="in"></span></div><span id="out"></span>';
    expect(screenOfTarget(document.getElementById('in'))).toBeNull();
    expect(screenOfTarget(document.getElementById('out'))).toBeNull();
    expect(screenOfTarget(null)).toBeNull();
  });
});

describe('the screen the pointer rests on', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts only once the pointer has stayed', () => {
    const rested = vi.fn();
    const hover = new ScreenHover(Date.now, rested);
    hover.over('a');
    vi.advanceTimersByTime(HOVER_WAKE - 1);
    expect(hover.resting()).toBeNull();
    expect(rested).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(hover.resting()).toBe('a');
    expect(rested).toHaveBeenCalledWith('a');
  });

  it('is not the screen a pointer passed over', () => {
    const rested = vi.fn();
    const hover = new ScreenHover(Date.now, rested);
    hover.over('a');
    vi.advanceTimersByTime(100);
    hover.over('b');
    vi.advanceTimersByTime(100);
    hover.over(null);
    vi.advanceTimersByTime(1000);
    expect(rested).not.toHaveBeenCalled();
    expect(hover.resting()).toBeNull();
  });

  it('keeps the time already waited when told the same screen again', () => {
    const rested = vi.fn();
    const hover = new ScreenHover(Date.now, rested);
    hover.over('a');
    vi.advanceTimersByTime(200);
    hover.over('a');
    vi.advanceTimersByTime(50);
    expect(rested).toHaveBeenCalledTimes(1);
  });

  it('is told by a screen that the pointer is on it, and that it has left', () => {
    const rested = vi.fn();
    const hover = new ScreenHover(Date.now, rested);
    hover.pointerOn('a', true);
    vi.advanceTimersByTime(HOVER_WAKE);
    expect(rested).toHaveBeenCalledWith('a');
    expect(hover.resting()).toBe('a');
    // Another screen leaving is not this one leaving.
    hover.pointerOn('b', false);
    expect(hover.resting()).toBe('a');
    hover.pointerOn('a', false);
    expect(hover.resting()).toBeNull();
  });

  it('follows the pointer over the document, and off the window', () => {
    document.body.innerHTML = '<div data-canvas-item="frame:f_1"><i id="in"></i></div><b id="out"></b>';
    const hover = new ScreenHover();
    const stop = hover.watch(document);
    document.getElementById('in')?.dispatchEvent(new Event('pointerover', { bubbles: true }));
    vi.advanceTimersByTime(HOVER_WAKE);
    expect(hover.resting()).toBe('f_1');
    document.getElementById('out')?.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(hover.resting()).toBeNull();
    document.getElementById('in')?.dispatchEvent(new Event('pointerover', { bubbles: true }));
    document.body.dispatchEvent(new Event('pointerout', { bubbles: true }));
    expect(hover.resting()).toBeNull();
    stop();
  });
});

describe('the times the page was opened with', () => {
  it('has none by default', () => {
    expect(restTimes('')).toEqual({});
    expect(restTimes('?other=1')).toEqual({});
  });
  it('takes one for both, in ms', () => {
    expect(restTimes('?rest-after=2000')).toEqual({ restAfter: 2000, restAfterInView: 2000 });
    expect(restTimes('?rest-after=0')).toEqual({ restAfter: 0, restAfterInView: 0 });
  });
  it('ignores what is not a time', () => {
    expect(restTimes('?rest-after=soon')).toEqual({});
    expect(restTimes('?rest-after=-5')).toEqual({});
    expect(restTimes('?rest-after=')).toEqual({});
  });
});
