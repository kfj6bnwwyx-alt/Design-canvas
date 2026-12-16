// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { GestureQuiet, WHEEL_QUIET } from './gestureQuiet.ts';

const fire = (type: string, init: Record<string, unknown> = {}) => {
  const e = new Event(type, { bubbles: true });
  Object.assign(e, init);
  window.dispatchEvent(e);
};

describe('GestureQuiet', () => {
  it('is busy while a button is held, which is a drag or a pan', () => {
    const q = new GestureQuiet();
    const stop = q.watch();
    expect(q.busy()).toBe(false);
    fire('pointerdown', { pointerId: 1 });
    expect(q.busy()).toBe(true);
    fire('pointerup', { pointerId: 1 });
    expect(q.busy()).toBe(false);
    fire('pointerdown', { pointerId: 2 });
    fire('pointercancel', { pointerId: 2 });
    expect(q.busy()).toBe(false);
    stop();
  });

  it('is busy for a moment after the wheel is turned, which is a pan', () => {
    let now = 1000;
    const q = new GestureQuiet(() => now);
    const stop = q.watch();
    fire('wheel');
    expect(q.busy()).toBe(true);
    now += WHEEL_QUIET;
    expect(q.busy()).toBe(false);
    stop();
    fire('wheel');
    expect(q.busy()).toBe(false);
  });
});
