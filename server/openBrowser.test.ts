import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { openBrowser, shouldOpen } from './openBrowser.ts';

const asked = { open: false, noOpen: false, bare: true, terminal: true };

describe('shouldOpen', () => {
  it('opens for canvas alone in a terminal', () => {
    expect(shouldOpen(asked)).toBe(true);
  });

  it('doesn’t with an address, or with no terminal', () => {
    expect(shouldOpen({ ...asked, bare: false })).toBe(false);
    expect(shouldOpen({ ...asked, terminal: false })).toBe(false);
  });

  it('opens when asked to', () => {
    expect(shouldOpen({ ...asked, open: true, bare: false, terminal: false })).toBe(true);
  });

  it('never when asked not to', () => {
    expect(shouldOpen({ ...asked, noOpen: true })).toBe(false);
    expect(shouldOpen({ ...asked, open: true, noOpen: true })).toBe(false);
  });
});

function fakeSpawn() {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  return { child, spawn: vi.fn(() => child) };
}

describe('openBrowser', () => {
  const address = 'http://localhost:4400/__canvas/';

  it.each([
    ['darwin', 'open'],
    ['linux', 'xdg-open'],
  ] as const)('on %s runs %s with the address as an argument, and no shell', (platform, command) => {
    const { spawn, child } = fakeSpawn();
    openBrowser(address, platform, spawn);
    expect(spawn).toHaveBeenCalledWith(command, [address], { stdio: 'ignore', detached: true });
    expect(child.unref).toHaveBeenCalled();
  });

  it('is no error where it can’t', () => {
    const { spawn, child } = fakeSpawn();
    openBrowser(address, 'linux', spawn);
    expect(() => child.emit('error', new Error('ENOENT'))).not.toThrow();
    expect(() =>
      openBrowser(address, 'darwin', () => {
        throw new Error('no');
      }),
    ).not.toThrow();
  });

  it('runs nothing on a system it has no command for', () => {
    const { spawn } = fakeSpawn();
    openBrowser(address, 'win32', spawn);
    expect(spawn).not.toHaveBeenCalled();
  });
});
