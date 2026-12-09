// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { onRootMade } from './pageRoots.ts';
import { ROOTS_KEY, type RootControl } from './shadowWrap.ts';

describe('onRootMade', () => {
  it("shares the early script's one control: each listener hears every root, a late one those made before it too", () => {
    let tell: (root: ShadowRoot) => void = () => {};
    const control: RootControl = {
      take(fn) {
        tell = fn;
      },
    };
    Reflect.set(window, ROOTS_KEY, control);
    const made = () => {
      const host = document.createElement('div');
      document.body.append(host);
      return host.attachShadow({ mode: 'open' });
    };
    const first: ShadowRoot[] = [];
    onRootMade(window, (r) => first.push(r));
    expect(Reflect.has(window, ROOTS_KEY)).toBe(false);
    const a = made();
    tell(a);
    const second: ShadowRoot[] = [];
    onRootMade(window, (r) => {
      second.push(r);
      throw new Error('a listener in trouble keeps the others hearing');
    });
    const third: ShadowRoot[] = [];
    onRootMade(window, (r) => third.push(r));
    const b = made();
    tell(b);
    expect(first).toEqual([a, b]);
    expect(second).toEqual([a, b]);
    expect(third).toEqual([a, b]);
  });
});
