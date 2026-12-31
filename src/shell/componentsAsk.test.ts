import { describe, expect, it } from 'vitest';
import { askComponent, askComponents, askNames, askSheet, askSheetWay } from './componentsAsk.ts';

const answers = (status: number, body: unknown) => {
  const asked: { url: string; body: unknown }[] = [];
  const ask = (async (url: string, init: RequestInit) => {
    asked.push({ url, body: JSON.parse(String(init.body)) });
    return { ok: status === 200, status, json: async () => body };
  }) as unknown as typeof fetch;
  return { ask, asked };
};

describe('asking for components', () => {
  it('posts for the list and for one by its id', async () => {
    const list = { components: [], complete: true, more: 0 };
    const a = answers(200, list);
    expect(await askComponents(a.ask)).toEqual(list);
    const b = answers(404, {});
    expect(await askComponent('a#A', b.ask)).toBe('gone');
    expect([a.asked[0].url, b.asked[0]]).toEqual([
      '/__canvas/api/components/list',
      { url: '/__canvas/api/components/one', body: { id: 'a#A' } },
    ]);
  });

  it('is null for a failure or an answer that is not one', async () => {
    expect(await askComponents(answers(500, {}).ask)).toBeNull();
    expect(await askComponents(answers(200, { components: 'x' }).ask)).toBeNull();
    expect(await askComponent('a#A', answers(200, { name: 'A' }).ask)).toBeNull();
    expect(await askComponents((() => Promise.reject(new Error('down'))) as unknown as typeof fetch)).toBeNull();
  });
});

it('takes every name the project has, and none from an answer that is no list of them', async () => {
  const said = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  const names = { names: ['Card', 'OrderCard'], complete: true, folder: 'src/ui' };
  expect(await askNames(said(names))).toEqual(names);
  expect(await askNames(said({ ...names, names: ['Card', 3] }))).toBeNull();
});

describe('asking for a sheet', () => {
  it('is how one can be shown and what it would have, or null for an answer that is neither', async () => {
    const can = { way: 'none', why: 'It ships.' };
    expect(await askSheetWay(answers(200, can).ask)).toEqual(can);
    expect(await askSheetWay(answers(200, { way: 'other', why: null }).ask)).toBeNull();
    const plan = {
      title: 'A sheet',
      path: '/.canvas-sheet/A.html',
      cells: 2,
      names: [],
      left: 0,
      missing: 1,
      out: 0,
      broken: null,
      paged: true,
      newFolder: false,
      why: null,
    };
    const a = answers(200, plan);
    expect(await askSheet('a#A', a.ask)).toEqual(plan);
    expect(a.asked[0]).toEqual({ url: '/__canvas/api/components/sheet', body: { id: 'a#A' } });
    expect(await askSheet(null, answers(200, { ...plan, path: '//elsewhere.test' }).ask)).toBeNull();
    expect(await askSheet(null, answers(404, {}).ask)).toBeNull();
  });
});
