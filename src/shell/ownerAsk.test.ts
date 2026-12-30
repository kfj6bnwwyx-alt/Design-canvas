import { describe, expect, it } from 'vitest';
import { askOwner, ownerKey } from './ownerAsk.ts';

const el = { id: 'n1', selector: '.a', classes: 'a', source: null, html: '<p>', text: 'x' };
const answer =
  (body: unknown, ok = true) =>
  async () =>
    new Response(JSON.stringify(body), { status: ok ? 200 : 500 });

describe('asking where an element is written', () => {
  it('asks again only for another element, or one that changed', () => {
    expect(ownerKey('f1', el)).toBe(ownerKey('f1', { ...el, text: 'y' }));
    for (const other of [{ id: 'n2' }, { classes: 'b' }, { source: 'a.tsx:1:1' }]) {
      expect(ownerKey('f1', { ...el, ...other })).not.toBe(ownerKey('f1', el));
    }
    expect(ownerKey('f2', el)).not.toBe(ownerKey('f1', el));
  });

  it('gives the server’s answer, and nothing for one it cannot read', async () => {
    const page = { kind: 'page', file: 'a', line: 1 };
    expect(await askOwner(el, answer(page))).toEqual(page);
    expect(await askOwner(el, answer({ kind: 'other' }))).toBeNull();
    expect(await askOwner(el, answer(page, false))).toBeNull();
    expect(await askOwner(el, async () => Promise.reject(new Error('down')))).toBeNull();
  });
});
