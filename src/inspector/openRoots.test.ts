// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { openRootsIn, watchOpenRoots } from './openRoots.ts';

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
