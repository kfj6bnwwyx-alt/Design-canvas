// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { openRootsIn, takeRootControl, WeakRoots, watchOpenRoots } from './openRoots.ts';
import { ROOTS_KEY } from './shadowWrap.ts';

const host = (html = '') => {
  const el = document.createElement('div');
  el.attachShadow({ mode: 'open' }).innerHTML = html;
  return el;
};

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('openRootsIn', () => {
  it('finds open roots, and roots inside them, but not closed ones', () => {
    const outer = host('<p></p>');
    const inner = host();
    outer.shadowRoot?.querySelector('p')?.append(inner);
    const closed = document.createElement('div');
    closed.attachShadow({ mode: 'closed' });
    document.body.append(outer, closed);
    expect(openRootsIn(document)).toEqual([outer.shadowRoot, inner.shadowRoot]);
  });

  it('takes no more than it may', () => {
    for (let i = 0; i < 5; i++) document.body.append(host());
    expect(openRootsIn(document, 3)).toHaveLength(3);
  });
});

describe('watchOpenRoots', () => {
  it('tells of roots in what comes into the page, until stopped', async () => {
    const heard: ShadowRoot[] = [];
    const stop = watchOpenRoots(document, (roots) => heard.push(...roots));
    const el = host();
    document.body.append(el);
    await new Promise((r) => setTimeout(r, 0));
    expect(heard).toEqual([el.shadowRoot]);
    stop();
    document.body.append(host());
    await new Promise((r) => setTimeout(r, 0));
    expect(heard).toHaveLength(1);
  });
});

describe('WeakRoots', () => {
  it('holds each root once, and lists those still alive', () => {
    const roots = new WeakRoots();
    const a = host();
    document.body.append(a);
    expect(roots.add(a.shadowRoot as ShadowRoot)).toBe(true);
    expect(roots.add(a.shadowRoot as ShadowRoot)).toBe(false);
    expect([...roots.alive()]).toEqual([a.shadowRoot]);
  });

  it('keeps no more than it may: roots out of the page go first, then new ones are turned away', () => {
    const roots = new WeakRoots(4);
    const gone = [host(), host()];
    const kept = [host(), host()];
    document.body.append(...gone, ...kept);
    for (const el of [...gone, ...kept]) roots.add(el.shadowRoot as ShadowRoot);
    for (const el of gone) el.remove();
    const more = host();
    document.body.append(more);
    expect(roots.add(more.shadowRoot as ShadowRoot)).toBe(true);
    expect([...roots.alive()]).toEqual([...kept.map((el) => el.shadowRoot), more.shadowRoot]);
    const full = [host(), host()];
    document.body.append(...full);
    expect(roots.add(full[0].shadowRoot as ShadowRoot)).toBe(true);
    expect(roots.add(full[1].shadowRoot as ShadowRoot)).toBe(false);
    expect(roots.size).toBe(4);
  });

  it('tells of each root still alive that it lets go, and takes it again once it’s back', () => {
    const dropped: ShadowRoot[] = [];
    const roots = new WeakRoots(2, (root) => dropped.push(root));
    const [away, stays, next] = [host(), host(), host()];
    document.body.append(away, stays, next);
    roots.add(away.shadowRoot as ShadowRoot);
    roots.add(stays.shadowRoot as ShadowRoot);
    away.remove();
    roots.add(next.shadowRoot as ShadowRoot);
    expect(dropped).toEqual([away.shadowRoot]);
    next.remove();
    document.body.append(away);
    expect(roots.add(away.shadowRoot as ShadowRoot)).toBe(true);
    expect(dropped).toEqual([away.shadowRoot, next.shadowRoot]);
  });
});

describe('pageRoots', () => {
  it('takes the early script’s control off the window once, and ignores anything else there', () => {
    const control = { take: () => {} };
    Object.defineProperty(window, ROOTS_KEY, { value: control, configurable: true });
    expect(takeRootControl(window)).toBe(control);
    expect(Object.hasOwn(window, ROOTS_KEY)).toBe(false);
    Object.defineProperty(window, ROOTS_KEY, { value: { take: 1 }, configurable: true });
    expect(takeRootControl(window)).toBe(null);
  });
});
