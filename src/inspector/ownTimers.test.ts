// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FRAMES_KEY } from './frameWrap.ts';

afterEach(() => {
  Reflect.deleteProperty(window, FRAMES_KEY);
  vi.resetModules();
});

const load = () => import('./ownTimers.ts');

describe('the inspector’s own timers', () => {
  it('are the ones the early script left, which the frame hold doesn’t hear', async () => {
    const timers = {
      setTimeout: vi.fn(() => 7),
      setInterval: vi.fn(() => 8),
      clearTimeout: vi.fn(),
      clearInterval: vi.fn(),
    };
    const controls = { hold() {}, release() {}, held() {}, onChange() {}, onFrame() {}, frame() {}, timers };
    Object.defineProperty(window, FRAMES_KEY, { value: controls, configurable: true });
    const own = await load();
    const fn = () => {};
    expect(own.setTimeout(fn, 5, 'a')).toBe(7);
    expect(timers.setTimeout).toHaveBeenCalledWith(fn, 5, 'a');
    expect(own.setInterval(fn, 5)).toBe(8);
    own.clearTimeout(7);
    own.clearInterval(8);
    expect(timers.clearTimeout).toHaveBeenCalledWith(7);
    expect(timers.clearInterval).toHaveBeenCalledWith(8);
  });

  it('are the window’s where there’s no early script', async () => {
    const own = await load();
    const fn = vi.fn();
    own.setTimeout(fn, 0);
    await new Promise((r) => globalThis.setTimeout(r, 10));
    expect(fn).toHaveBeenCalledOnce();
  });

  it('are written bare in the inspector, so the bundles’ inject reaches every one', () => {
    const dir = path.join(import.meta.dirname);
    const reached = /\b(?:window|globalThis|self)\.(?:set|clear)(?:Timeout|Interval)\b/;
    const missed = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'ownTimers.ts')
      .filter((f) => reached.test(fs.readFileSync(path.join(dir, f), 'utf8')));
    expect(missed).toEqual([]);
  });

  it('are put in by every build of the inspector', () => {
    const root = path.join(import.meta.dirname, '../..');
    for (const file of ['scripts/build.mjs', 'scripts/ensureInspector.ts', 'server/shellFiles.ts']) {
      expect(fs.readFileSync(path.join(root, file), 'utf8'), file).toContain('src/inspector/ownTimers.ts');
    }
  });
});
