// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TreeWatch } from './treeWatch.ts';

/** Lets the observer hand over what it saw, and a call that is due run. */
const pass = (ms = 1) => vi.advanceTimersByTimeAsync(ms);

const watches: TreeWatch[] = [];
const following = () => {
  const changed = vi.fn();
  const watch = new TreeWatch(document, changed);
  watches.push(watch);
  watch.follow(true);
  return { changed, watch };
};
const add = (to: ParentNode, tag = 'p') => to.appendChild(document.createElement(tag));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
});

afterEach(() => {
  for (const watch of watches.splice(0)) watch.follow(false);
  vi.useRealTimers();
});

describe('TreeWatch', () => {
  it('says so once for many changes within half a second', async () => {
    const { changed } = following();
    const main = document.querySelector('main') as HTMLElement;
    for (let i = 0; i < 20; i++) add(main);
    await pass();
    expect(changed).toHaveBeenCalledTimes(1);
    // More soon after: nothing until the half second is up, then once, for the last of them too.
    for (let i = 0; i < 4; i++) {
      add(main);
      await pass(100);
    }
    expect(changed).toHaveBeenCalledTimes(1);
    await pass(200);
    expect(changed).toHaveBeenCalledTimes(2);
    await pass(2000);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('is not put off for ever by a page that never stops changing', async () => {
    const { changed } = following();
    const h1 = document.querySelector('h1') as HTMLElement;
    for (let i = 0; i < 40; i++) {
      h1.textContent = `${i}`;
      await pass(50);
    }
    // Two seconds of changes: at the start and every half second after.
    expect(changed.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(changed.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it.each(['class', 'id', 'hidden', 'open', 'role', 'aria-label', 'alt'])('hears the %s attribute', async (name) => {
    const { changed } = following();
    document.querySelector('h1')?.setAttribute(name, 'x');
    await pass();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('hears text changed in place', async () => {
    const { changed } = following();
    const text = document.querySelector('h1')?.firstChild as Text;
    text.data = 'Bye';
    await pass();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('hears a change in an open shadow root', async () => {
    const host = add(document.body, 'div');
    const root = host.attachShadow({ mode: 'open' });
    const { changed } = following();
    add(root);
    await pass();
    expect(changed).toHaveBeenCalledTimes(1);
    // And one that arrives after it started, with its host.
    const late = document.createElement('div');
    const inner = late.attachShadow({ mode: 'open' });
    document.body.append(late);
    await pass(600);
    changed.mockClear();
    add(inner);
    await pass(600);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('ignores the canvas’s own elements', async () => {
    const { changed } = following();
    const ours = add(document.documentElement, 'canvas-inspector-overlay');
    add(ours);
    ours.className = 'x';
    ours.remove();
    await pass(600);
    expect(changed).not.toHaveBeenCalled();
  });

  it('ignores a style attribute', async () => {
    const { changed } = following();
    const h1 = document.querySelector('h1') as HTMLElement;
    h1.style.color = 'red';
    h1.setAttribute('data-count', '2');
    await pass(600);
    expect(changed).not.toHaveBeenCalled();
  });

  it('watches nothing until asked, and nothing after it is told to stop', async () => {
    const changed = vi.fn();
    const watch = new TreeWatch(document, changed);
    const root = add(document.body, 'div').attachShadow({ mode: 'open' });
    add(document.body);
    await pass(600);
    expect(changed).not.toHaveBeenCalled();
    watch.follow(true);
    add(document.body);
    await pass();
    expect(changed).toHaveBeenCalledTimes(1);
    // A change still waiting its turn is dropped with the rest.
    add(document.body);
    await pass();
    watch.follow(false);
    add(document.body);
    add(root);
    await pass(2000);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
