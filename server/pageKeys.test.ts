import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../src/shared/pageKey.ts';
import { json } from './http.ts';
import { PageKeys } from './pageKeys.ts';
import { api, at } from './routes/route.ts';
import { answering } from './routes.ts';

/** `run`: the run that is going, if any. */
function keys(run?: string, terminal = true) {
  const state = { run };
  const onRefused = vi.fn();
  const all = new PageKeys({ run: () => state.run, ...(terminal && { onRefused }) });
  const given = (asked = {}) => {
    const key = all.give(asked);
    if (!key) throw new Error('Refused');
    return key;
  };
  return { all, state, onRefused, given };
}

describe('PageKeys', () => {
  it('gives a page a key of its own while no run is going, long and never the same', () => {
    const { all, given } = keys();
    const [one, two] = [given(), given()];
    expect(one).not.toBe(two);
    for (const key of [one, two]) {
      expect(key).toMatch(/^[\w-]{43}$/);
      expect(all.holds(key)).toBe(true);
    }
  });

  it('gives none while one is, but goes on knowing those it gave: a browser that kept its key asks for no other', () => {
    const { all, state, given } = keys();
    const key = given();
    state.run = 'r1';
    for (const wrong of [undefined, null, '', 'x', 1, {}, [key], key.slice(1)]) {
      expect(all.give({ key: wrong })).toBeNull();
      expect(all.give({ pass: wrong })).toBeNull();
    }
    expect(all.give({ key })).toBe(key);
    // One canvas's key says nothing to the next one started there.
    expect(keys('r1').all.give({ key })).toBeNull();
  });

  it('offers the person one link a run, whatever asks, good once', () => {
    const { all, state, onRefused } = keys('r1');
    for (let i = 0; i < 5; i++) expect(all.give({})).toBeNull();
    expect(onRefused).toHaveBeenCalledTimes(1);
    const [[pass]] = onRefused.mock.calls;
    expect(all.holds(pass)).toBe(false);
    const key = all.give({ pass });
    expect(key && all.holds(key)).toBe(true);
    expect(all.give({ pass })).toBeNull();
    // Used, it isn't printed again in the same run, which a program could ask for over and over.
    expect(onRefused).toHaveBeenCalledTimes(1);
    state.run = 'r2';
    expect(all.give({})).toBeNull();
    expect(onRefused).toHaveBeenCalledTimes(2);
  });

  it('lets a link go once nobody needs one', () => {
    const { all, state, onRefused } = keys('r1');
    all.give({});
    const [[pass]] = onRefused.mock.calls;
    state.run = undefined;
    all.give({});
    state.run = 'r2';
    expect(all.give({ pass })).toBeNull();
  });

  it('ends a link with the run it was printed for, though nobody asked for a key between the two', () => {
    const { all, state, onRefused } = keys('r1');
    all.give({});
    const [[pass]] = onRefused.mock.calls;
    state.run = 'r2';
    expect(all.give({ pass })).toBeNull();
    // The next run's own is another, and good.
    const [, [next]] = onRefused.mock.calls;
    expect(all.give({ pass })).toBeNull();
    expect(all.holds(all.give({ pass: next }))).toBe(true);
  });

  it('with no terminal makes no link, and says only what is true and possible', () => {
    const none = keys('r1', false).all;
    expect(none.give({})).toBeNull();
    expect(none.refusal).not.toMatch(/link|print|terminal/);
    for (const { refusal } of [none, keys('r1').all]) {
      expect(refusal).toMatch(/can’t be shown what is here/);
      expect(refusal).toMatch(/Stop/);
      expect(refusal).toMatch(/once this run ends/);
      expect(refusal).toMatch(/browser that already has the canvas open/);
    }
    expect(keys('r1').all.refusal).toMatch(/link printed/);
  });

  it('keeps the key in use however many others are asked for', () => {
    const { all, given } = keys();
    const [mine, unused] = [given(), given()];
    for (let i = 0; i < 600; i++) {
      given();
      all.holds(mine);
    }
    expect(all.holds(mine)).toBe(true);
    expect(all.holds(unused)).toBe(false);
  });
});

it('is needed by a route that acts and nobody has thought about', async () => {
  const { all, given } = keys();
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
  expect((await ask({ [PAGE_KEY]: given() })).status).toBe(200);
  server.close();
});
