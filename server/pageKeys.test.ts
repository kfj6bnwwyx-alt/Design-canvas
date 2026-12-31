import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../src/shared/pageKey.ts';
import { json } from './http.ts';
import { PageKeys } from './pageKeys.ts';
import { api, at } from './routes/route.ts';
import { answering } from './routes.ts';

function keys(working = false) {
  const state = { working, now: 0 };
  const onRefused = vi.fn();
  const all = new PageKeys({ isWorking: () => state.working, onRefused, now: () => state.now });
  const grant = (pass?: unknown) => {
    const given = all.give(pass);
    if (!given) throw new Error('Refused');
    return given;
  };
  return { all, state, onRefused, grant };
}

describe('PageKeys', () => {
  it('gives a page a key of its own while no run is going, long and never the same', () => {
    const { all, grant } = keys();
    const [one, two] = [grant(), grant()];
    expect(new Set([one.key, one.pass, two.key, two.pass]).size).toBe(4);
    for (const { key, pass } of [one, two]) {
      expect(key).toMatch(/^[\w-]{43}$/);
      expect(all.holds(key)).toBe(true);
      // A pass is no key, nor a key a pass.
      expect(all.holds(pass)).toBe(false);
    }
  });

  it('gives none while one is, but for a pass, good once', () => {
    const { all, state, grant } = keys();
    const { key, pass } = grant();
    state.working = true;
    for (const wrong of [undefined, null, '', key, 'x', 1, {}, [pass]]) expect(all.give(wrong)).toBeNull();
    expect(all.holds(key)).toBe(true);
    const next = grant(pass);
    expect(all.give(pass)).toBeNull();
    expect(all.holds(next.key)).toBe(true);
  });

  it('uses a pass up even when no run was going', () => {
    const { all, state, grant } = keys();
    const { pass } = grant();
    grant(pass);
    state.working = true;
    expect(all.give(pass)).toBeNull();
  });

  it('holds a pass a minute once its page has gone, and makes none by saying so', () => {
    const { all, state, grant } = keys();
    const [closed, reloaded] = [grant(), grant()];
    state.working = true;
    all.leaving(closed.pass);
    all.leaving(reloaded.pass);
    all.leaving('made-up');
    state.now = 59_000;
    expect(all.give(reloaded.pass)).not.toBeNull();
    expect(all.give('made-up')).toBeNull();
    state.now = 60_000;
    expect(all.give(closed.pass)).toBeNull();
  });

  it('offers the person a link when it refuses, not over and over, and for five minutes', () => {
    const { all, state, onRefused } = keys(true);
    all.give(undefined);
    all.give(undefined);
    expect(onRefused).toHaveBeenCalledTimes(1);
    state.now = 5 * 60_000;
    expect(all.give(onRefused.mock.calls[0][0])).toBeNull();
    expect(onRefused).toHaveBeenCalledTimes(2);
    expect(all.give(onRefused.mock.calls[1][0])).not.toBeNull();
  });

  it('keeps the key in use however many others are asked for', () => {
    const { all, grant } = keys();
    const [mine, unused] = [grant(), grant()];
    for (let i = 0; i < 600; i++) {
      grant();
      all.holds(mine.key);
    }
    expect(all.holds(mine.key)).toBe(true);
    expect(all.holds(unused.key)).toBe(false);
  });
});

it('is needed by a route that acts and nobody has thought about', async () => {
  const { all, grant } = keys();
  const did = vi.fn();
  const route = at(api('brand/new'), (_req, res) => json(res, { did: did() }), 'POST');
  const server = http.createServer(answering([route], (_req, _res, next) => next(), all));
  await new Promise<void>((done) => server.listen(0, done));
  const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  const ask = (more = {}) =>
    fetch(`${origin}/__canvas/api/brand/new`, { method: 'POST', headers: { origin, ...more } });
  const refused = await ask();
  expect(refused.status).toBe(403);
  expect(refused.headers.has(NEEDS_PAGE_KEY)).toBe(true);
  expect(did).not.toHaveBeenCalled();
  expect((await ask({ [PAGE_KEY]: grant().key })).status).toBe(200);
  server.close();
});
