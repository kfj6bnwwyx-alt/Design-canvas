// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RootWatch } from './rootWatch.ts';
import { ThemeFollow } from './themeFollow.ts';

const root = document.documentElement;
const settle = () => new Promise((r) => setTimeout(r, 0));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

afterEach(() => {
  root.className = '';
  root.removeAttribute('data-theme');
  root.removeAttribute('style');
  root.removeAttribute('data-canvas-x');
});

describe('RootWatch', () => {
  it('looks at the root only while wanted', async () => {
    let wanted = false;
    const changed = vi.fn();
    const watch = new RootWatch(document, () => wanted, changed, 0);
    watch.update();
    expect(watch.watching).toBe(false);
    root.classList.add('dark');
    await wait(5);
    expect(changed).not.toHaveBeenCalled();
    wanted = true;
    watch.update();
    root.setAttribute('data-theme', 'sepia');
    await wait(5);
    expect(changed).toHaveBeenCalledTimes(1);
    wanted = false;
    watch.update();
    expect(watch.watching).toBe(false);
    root.classList.remove('dark');
    await wait(5);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('passes over the root’s inline style and the canvas’s own marks', async () => {
    const changed = vi.fn();
    new RootWatch(document, () => true, changed, 0).update();
    root.style.setProperty('--scroll', '10px');
    root.setAttribute('data-canvas-x', '1');
    await wait(5);
    expect(changed).not.toHaveBeenCalled();
  });

  it('tells at most once a gap, however often the root changes', async () => {
    const changed = vi.fn();
    new RootWatch(document, () => true, changed, 60).update();
    for (let i = 0; i < 5; i++) {
      root.classList.toggle('dark');
      await settle();
    }
    await wait(5);
    expect(changed).toHaveBeenCalledTimes(1);
    await wait(80);
    expect(changed).toHaveBeenCalledTimes(2);
  });
});

describe('ThemeFollow', () => {
  it('tells the board while it follows, and looks at nothing once it stops', async () => {
    const send = vi.fn();
    const follow = new ThemeFollow(document, send, 0);
    expect(follow.watching).toBe(false);
    follow.follow(true);
    root.classList.add('dark');
    await wait(5);
    expect(send).toHaveBeenCalledWith({ type: 'root-changed' });
    follow.follow(false);
    expect(follow.watching).toBe(false);
  });
});
