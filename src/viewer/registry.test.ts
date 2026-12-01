import { describe, expect, it } from 'vitest';
import { ScreenRegistry } from './registry.ts';

const frame = (win: object) => ({ contentWindow: win }) as unknown as HTMLIFrameElement;

describe('ScreenRegistry', () => {
  it('finds a frame by its screen, and a screen by its window', () => {
    const r = new ScreenRegistry();
    const a = {};
    const b = {};
    r.register('f_a', frame(a));
    r.register('f_b', frame(b));
    expect(r.get('f_b')?.contentWindow).toBe(b);
    expect(r.screenOf(a as Window)).toBe('f_a');
    expect(r.screenOf(b as Window)).toBe('f_b');
    expect(r.ids()).toEqual(['f_a', 'f_b']);
  });

  it('knows no screen for a window that is not one of its own', () => {
    const r = new ScreenRegistry();
    r.register('f_a', frame({}));
    expect(r.screenOf({} as Window)).toBeNull();
    expect(r.screenOf(null)).toBeNull();
  });

  it('forgets a frame that goes', () => {
    const r = new ScreenRegistry();
    const win = {};
    r.register('f_a', frame(win));
    r.register('f_a', null);
    expect(r.get('f_a')).toBeUndefined();
    expect(r.screenOf(win as Window)).toBeNull();
  });
});
