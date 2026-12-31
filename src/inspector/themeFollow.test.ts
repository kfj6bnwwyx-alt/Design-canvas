// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RootWatch } from './rootWatch.ts';
import { ThemeFollow } from './themeFollow.ts';

const root = document.documentElement;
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
    // A clock of its own: on a busy machine 60 real ms go by between two of these changes.
    vi.useFakeTimers();
    try {
      const changed = vi.fn();
      const watch = new RootWatch(
        document,
        () => true,
        changed,
        60,
        () => Date.now(),
      );
      watch.update();
      for (let i = 0; i < 5; i++) {
        root.classList.toggle('dark');
        await vi.advanceTimersByTimeAsync(5);
      }
      expect(changed).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(60);
      expect(changed).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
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

describe('RootWatch beyond the root', () => {
  const heard = async (change: () => void) => {
    const changed = vi.fn();
    const watch = new RootWatch(document, () => true, changed, 0);
    watch.update();
    change();
    await wait(5);
    return changed.mock.calls.length > 0;
  };
  const link = () => {
    const el = document.createElement('link');
    el.rel = 'stylesheet';
    return el;
  };

  it('hears a class on the body, and not the body’s inline style', async () => {
    expect(await heard(() => document.body.classList.add('night'))).toBe(true);
    expect(await heard(() => document.body.style.setProperty('overflow', 'hidden'))).toBe(false);
  });

  it('hears a stylesheet put in the head, disabled, rewritten and taken out', async () => {
    const el = link();
    expect(await heard(() => document.head.append(el))).toBe(true);
    expect(await heard(() => el.setAttribute('disabled', ''))).toBe(true);
    expect(await heard(() => el.remove())).toBe(true);
    const style = document.createElement('style');
    document.head.append(style);
    expect(await heard(() => (style.textContent = ':root { --a: 1 }'))).toBe(true);
    style.remove();
  });

  it('passes over the rest of the page, and the rest of the head', async () => {
    const div = document.createElement('div');
    document.body.append(div);
    expect(await heard(() => div.classList.add('open'))).toBe(false);
    expect(await heard(() => div.append(document.createElement('span')))).toBe(false);
    expect(await heard(() => document.head.append(document.createElement('meta')))).toBe(false);
  });
});

describe('RootWatch beyond the observed elements', () => {
  const watched = () => {
    const changed = vi.fn();
    const want = { on: true };
    const watch = new RootWatch(
      document,
      () => want.on,
      changed,
      0,
      () => performance.now(),
      5,
    );
    watch.update();
    const stop = () => {
      want.on = false;
      watch.update();
    };
    return { stop, changed };
  };

  it('finds a sheet disabled from script, and one put in the body, then stops looking', async () => {
    const style = document.createElement('style');
    style.textContent = ':root { --a: 1 }';
    document.head.append(style);
    const { stop, changed } = watched();
    await wait(20);
    expect(changed).not.toHaveBeenCalled();
    (style.sheet as CSSStyleSheet).disabled = true;
    await wait(20);
    expect(changed).toHaveBeenCalledTimes(1);
    const inBody = document.createElement('style');
    document.body.append(inBody);
    await wait(20);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    inBody.remove();
    await wait(20);
    expect(changed).toHaveBeenCalledTimes(2);
    style.remove();
  });

  it('hears the system going light or dark, while watched only', async () => {
    const heard = new Set<() => void>();
    const query = {
      addEventListener: (_: string, f: () => void) => heard.add(f),
      removeEventListener: (_: string, f: () => void) => heard.delete(f),
    };
    const spy = vi.spyOn(window, 'matchMedia').mockReturnValue(query as unknown as MediaQueryList);
    const { stop, changed } = watched();
    expect(spy).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    for (const f of heard) f();
    await wait(5);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
    expect(heard.size).toBe(0);
    spy.mockRestore();
  });
});
