import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { PAGE_KEY } from '../../src/shared/pageKey.ts';
import { PageKeys } from '../pageKeys.ts';
import { answering, type RouteOptions } from '../routes.ts';
import { componentRoutes } from './components.ts';

/** None of these needs a key. */
const KEYS = new PageKeys({ run: () => undefined });
const KEY = KEYS.give({}) ?? '';

/** A server with the routes, and what `post` says to it from its own page or from another. */
async function served(components: object, root = '/nowhere', sheets: object = {}) {
  const routes = componentRoutes({ components, root, sheets } as unknown as RouteOptions);
  const server = http.createServer(answering(routes, (_req, _res, next) => next(), KEYS));
  await new Promise<void>((done) => server.listen(0, done));
  const own = `http://localhost:${(server.address() as AddressInfo).port}`;
  const post = (name: string, body: object, origin = own) =>
    fetch(`${own}/__canvas/api/components/${name}`, {
      method: 'POST',
      headers: { origin, [PAGE_KEY]: KEY },
      body: JSON.stringify(body),
    });
  return { post, close: () => server.close() };
}

it('lists and describes components for the canvas’s own page only, by an id it looks up', async () => {
  const asked: string[] = [];
  const { post, close } = await served({
    list: async () => ({ components: [], complete: true, more: 0 }),
    detail: async (id: string) => {
      asked.push(id);
      return id === 'a#A' ? { id, name: 'A', file: 'a.tsx', line: 1, end: 1 } : null;
    },
  });
  expect(await (await post('list', {})).json()).toEqual({ components: [], complete: true, more: 0 });
  expect((await post('list', {}, 'http://elsewhere.test')).status).toBe(403);
  expect((await post('one', { id: 'a#A' }, 'http://elsewhere.test')).status).toBe(403);
  // Its file can't be read here, so it may be used in it.
  expect(await (await post('one', { id: 'a#A' })).json()).toMatchObject({ id: 'a#A', usedInside: true });
  expect((await post('one', { id: 7 })).status).toBe(404);
  expect(asked).toEqual(['a#A', '']);
  close();
});

it('says what slots hold for the own page only, and only for contents that are contents', async () => {
  const { post, close } = await served({ slots: async () => [] });
  const contents = { at: 'A.tsx:1:1', around: null, held: [], bare: true };
  expect(await (await post('slots', { id: 'a#A', contents })).json()).toEqual([]);
  expect((await post('slots', { id: 'a#A', contents }, 'http://elsewhere.test')).status).toBe(403);
  expect((await post('slots', { id: 'a#A', contents: { at: 1 } })).status).toBe(404);
  close();
});

it('says what names are taken and what an element is made by, for the own page only', async () => {
  const names = { names: ['Card'], complete: true, folder: 'src/ui' };
  const asked: unknown[] = [];
  const madeBy = async (el: object, around: string | null) => {
    asked.push({ ...el, around });
    return null;
  };
  const { post, close } = await served({ names: async () => names, madeBy });
  expect(await (await post('names', {})).json()).toEqual(names);
  expect((await post('names', {}, 'http://elsewhere.test')).status).toBe(403);
  const element = { classes: 'box', html: '<div>', source: 'src/A.tsx:1:1', around: 7 };
  expect((await post('made', element)).status).toBe(404);
  expect((await post('made', element, 'http://elsewhere.test')).status).toBe(403);
  expect(asked).toEqual([{ classes: 'box', html: '<div>', text: '', source: 'src/A.tsx:1:1', around: null }]);
  close();
});

it('names no folder of the machine when the source could not be read', async () => {
  const components = { owner: () => Promise.reject(new Error("ENOENT: '/somewhere/private/project'")) };
  const [route] = componentRoutes({ components } as unknown as RouteOptions);
  const server = http.createServer((req, res) => void route.handle(req, res));
  await new Promise<void>((done) => server.listen(0, done));
  const own = `http://localhost:${(server.address() as AddressInfo).port}`;
  const res = await fetch(`${own}/__canvas/api/components/owner`, {
    method: 'POST',
    headers: { origin: own },
    body: '{}',
  });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain('private');
  server.close();
});

it('says how a sheet can be shown and what it would have, for the own page only', async () => {
  const asked: unknown[] = [];
  const plan = async (id: string | null) => {
    asked.push(id);
    return id === 'gone' || id === '' ? null : { title: 'Button sheet' };
  };
  const { post, close } = await served({}, '/nowhere', { way: async () => ({ way: 'page', why: null }), plan });
  expect(await (await post('sheet-way', {})).json()).toEqual({ way: 'page', why: null });
  expect((await post('sheet-way', {}, 'http://elsewhere.test')).status).toBe(403);
  expect((await post('sheet', { id: 'a#A' }, 'http://elsewhere.test')).status).toBe(403);
  expect(await (await post('sheet', { id: 'a#A' })).json()).toEqual({ title: 'Button sheet' });
  expect((await post('sheet', { id: 'gone' })).status).toBe(404);
  await post('sheet', { id: null });
  // Neither a component nor all of them.
  expect((await post('sheet', { id: 7 })).status).toBe(404);
  expect(asked).toEqual(['a#A', 'gone', null, '']);
  close();
});
