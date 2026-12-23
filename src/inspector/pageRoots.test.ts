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

  it('keeps a frame’s page apart: asked about first, it takes nothing from the page around it', () => {
    /** A page with an early script, and what tells of a root it makes. */
    const page = () => {
      let heard: ((root: ShadowRoot) => void) | null = null;
      const control: RootControl = {
        take(fn) {
          heard = fn;
        },
      };
      const win = { document: document.implementation.createHTMLDocument(''), [ROOTS_KEY]: control };
      const make = () => {
        const root = win.document.createElement('div').attachShadow({ mode: 'open' });
        heard?.(root);
        return root;
      };
      return { win: win as unknown as Window, make };
    };
    const [inner, outer] = [page(), page()];
    const ofInner: ShadowRoot[] = [];
    const ofOuter: ShadowRoot[] = [];
    onRootMade(inner.win, (r) => ofInner.push(r));
    onRootMade(outer.win, (r) => ofOuter.push(r));
    const [a, b] = [inner.make(), outer.make()];
    expect(ofInner).toEqual([a]);
    expect(ofOuter).toEqual([b]);
  });
});
