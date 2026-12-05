import { describe, expect, it } from 'vitest';
import { AppAddress } from './appAddress.ts';

describe('AppAddress', () => {
  it('is reached at its named address until it moves, and back after a reset', () => {
    const app = new AppAddress('http://localhost:5173/en/');
    expect(app.live.href).toBe('http://localhost:5173/en/');
    expect(app.movedTo).toBeNull();
    app.moveTo(new URL('http://localhost:5174/'));
    expect(app.live.origin).toBe('http://localhost:5174');
    expect(app.named.href).toBe('http://localhost:5173/en/');
    expect(app.movedTo).toBe('http://localhost:5174');
    app.reset();
    expect(app.live.origin).toBe('http://localhost:5173');
  });

  it("doesn't count a move to where it already is, and never moves to another protocol", () => {
    const app = new AppAddress('http://localhost:5173/');
    app.moveTo(new URL('http://localhost:5173/x'));
    expect(app.movedTo).toBeNull();
    expect(() => app.moveTo(new URL('https://localhost:5174/'))).toThrow();
  });

  it('takes either origin off an address, and nothing that only starts like one', () => {
    const app = new AppAddress('http://localhost:5173/');
    app.moveTo(new URL('http://localhost:5174/'));
    expect(app.pathOf('http://localhost:5174/a?b')).toBe('/a?b');
    expect(app.pathOf('http://localhost:5173')).toBe('/');
    expect(app.pathOf('http://localhost:51730/a')).toBeNull();
    expect(app.pathOf('http://example.com/a')).toBeNull();
    expect(app.pathOf('http://example.co/abc/x')).toBeNull();
  });
});

describe('connection', () => {
  it('names an IPv6 address without brackets', () => {
    const app = new AppAddress('http://localhost:5173/');
    app.moveTo(new URL('http://[::1]:5174/'));
    expect(app.connection()).toEqual({ protocol: 'http:', hostname: '::1', port: '5174' });
  });

  it('reaches a name under .localhost on this machine, never through DNS', () => {
    const app = new AppAddress('http://localhost:5173/');
    app.moveTo(new URL('http://app.localhost:5174/'));
    expect(app.connection()).toEqual({ protocol: 'http:', hostname: 'localhost', port: '5174' });
    expect(app.live.host).toBe('app.localhost:5174');
  });

  it('gives each move its own id, and none when it is back', () => {
    const app = new AppAddress('http://localhost:5173/');
    expect(app.moveId).toBeNull();
    app.moveTo(new URL('http://localhost:5174/'));
    const first = app.moveId;
    app.reset();
    expect(app.moveId).toBeNull();
    app.moveTo(new URL('http://localhost:5175/'));
    expect(app.moveId).not.toBe(first);
  });
});

describe('a move back and forth', () => {
  it('keeps the id of a move to the same place soon after going back, so the notice is not new', () => {
    let now = 0;
    const app = new AppAddress('http://localhost:5173/', () => now);
    app.moveTo(new URL('http://localhost:5174/'));
    const first = app.moveId;
    now = 10_000;
    app.reset();
    now = 20_000;
    app.moveTo(new URL('http://localhost:5174/'));
    expect(app.moveId).toBe(first);
    app.reset();
    app.moveTo(new URL('http://localhost:5175/'));
    expect(app.moveId).not.toBe(first);
    app.reset();
    now = 200_000;
    app.moveTo(new URL('http://localhost:5175/'));
    expect(app.moveId).not.toBe(first);
  });

  it('keeps the id of a move to where it already is', () => {
    const app = new AppAddress('http://localhost:5173/');
    app.moveTo(new URL('http://localhost:5174/'));
    const first = app.moveId;
    app.moveTo(new URL('http://localhost:5174/'));
    expect(app.moveId).toBe(first);
  });
});
