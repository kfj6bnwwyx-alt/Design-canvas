// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_WAITING, wrapAttachShadow } from './shadowWrap.ts';

const native = Element.prototype.attachShadow;

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  Element.prototype.attachShadow = native;
});

const host = () => document.body.appendChild(document.createElement('div'));

describe('wrapAttachShadow', () => {
  it('hands over the open roots made before it was taken, and each one made after', () => {
    const control = wrapAttachShadow(window);
    const early = host().attachShadow({ mode: 'open' });
    const heard: ShadowRoot[] = [];
    control?.take((root) => heard.push(root));
    expect(heard).toEqual([early]);
    const late = host().attachShadow({ mode: 'open' });
    expect(heard).toEqual([early, late]);
  });

  it('never sees a closed root', () => {
    const control = wrapAttachShadow(window);
    host().attachShadow({ mode: 'closed' });
    const heard: ShadowRoot[] = [];
    control?.take((root) => heard.push(root));
    host().attachShadow({ mode: 'closed' });
    expect(heard).toEqual([]);
  });

  it('looks like the browser’s own, and fails as it does', () => {
    wrapAttachShadow(window);
    expect(Element.prototype.attachShadow.name).toBe(native.name);
    expect(Element.prototype.attachShadow.length).toBe(native.length);
    const el = host();
    el.attachShadow({ mode: 'open' });
    let mine: unknown;
    let theirs: unknown;
    try {
      el.attachShadow({ mode: 'open' });
    } catch (e) {
      mine = e;
    }
    const other = host();
    native.call(other, { mode: 'open' });
    try {
      native.call(other, { mode: 'open' });
    } catch (e) {
      theirs = e;
    }
    expect(mine).toBeDefined();
    expect((mine as Error).constructor).toBe((theirs as Error).constructor);
  });

  it('keeps a bounded number waiting, and a listener that throws never reaches the page', () => {
    const control = wrapAttachShadow(window);
    for (let i = 0; i < MAX_WAITING + 5; i++) host().attachShadow({ mode: 'open' });
    let count = 0;
    control?.take(() => {
      count++;
      throw new Error('ours');
    });
    expect(count).toBe(MAX_WAITING);
    expect(() => host().attachShadow({ mode: 'open' })).not.toThrow();
  });
});
