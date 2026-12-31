import { describe, expect, it } from 'vitest';
import { askOwner, ownerKey, ownerSubject } from './ownerAsk.ts';

const el = { id: 'n1', selector: '.a', classes: 'a', source: null, html: '<p>', text: 'x' };
const answer =
  (body: unknown, ok = true) =>
  async () =>
    new Response(JSON.stringify(body), { status: ok ? 200 : 500 });

describe('asking where an element is written', () => {
  it('asks again only for another element, or one that changed', () => {
    const key = (frameId: string, over = {}) => ownerKey({ frameId, el: { ...el, ...over } });
    expect(key('f1')).toBe(key('f1', { text: 'y' }));
    for (const other of [{ id: 'n2' }, { classes: 'b' }, { source: 'a.tsx:1:1' }]) {
      expect(key('f1', other)).not.toBe(key('f1'));
    }
    expect(key('f2')).not.toBe(key('f1'));
  });

  it('gives the server’s answer, and nothing for one it cannot read', async () => {
    const page = { kind: 'page', file: 'a', line: 1 };
    expect(await askOwner(el, answer(page))).toEqual(page);
    for (const odd of [{ kind: 'other' }, { kind: 'unknown', why: 'odd' }, { ...page, kind: 'component' }]) {
      expect(await askOwner(el, answer(odd))).toBeNull();
    }
    expect(await askOwner(el, answer(page, false))).toBeNull();
    expect(await askOwner(el, async () => Promise.reject(new Error('down')))).toBeNull();
  });

  it('asks nothing of a draft, or where the canvas does not say', () => {
    const on = { componentsOn: true, canMarkSource: true };
    const frames = [
      { id: 'f1', path: '/' },
      { id: 'f2', path: '/__canvas-draft/idea' },
    ];
    expect(ownerSubject({ frameId: 'f1', el }, frames, on)).toEqual({ frameId: 'f1', el, couldMark: true });
    expect(ownerSubject({ frameId: 'f2', el }, frames, on)).toBeNull();
    expect(ownerSubject({ frameId: 'f1', el }, frames, { ...on, componentsOn: false })).toBeNull();
    expect(ownerSubject(null, frames, on)).toBeNull();
    // A page that marks its elements has the plugin already.
    const within = { ...el, sourceWithin: 'src/A.tsx:1:1' };
    expect(ownerSubject({ frameId: 'f1', el: within }, frames, on)?.couldMark).toBe(false);
  });
});
