import { describe, expect, it, vi } from 'vitest';
import type { DocInfo } from '../shared/docs.ts';
import {
  createDoc,
  createDocWith,
  KEEPALIVE_BODY,
  listedDocs,
  movedDoc,
  readDoc,
  renameDocFile,
  staleDocs,
  withDocInfo,
  withListedDocs,
  writeDoc,
} from './docFiles.ts';

const answer = (body: unknown, status = 200) =>
  vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));

const doc = (slug: string, text: string) => ({ slug, text, updatedAt: '2026-12-01T00:00:00.000Z' });

describe('the server’s documents', () => {
  it('lists them, dropping what isn’t one', async () => {
    const get = answer({ docs: [doc('brief', '# Brief'), { slug: '../x', text: '' }] });
    const list = (await listedDocs(get))?.docs;
    expect(list?.map((d) => [d.slug, d.title])).toEqual([['brief', 'Brief']]);
    expect(get).toHaveBeenCalledWith('/__canvas/api/docs');
  });

  it('says it couldn’t list them when the server fails', async () => {
    expect(await listedDocs(answer({ error: 'no' }, 500))).toBeNull();
    expect(await listedDocs(answer({}))).toBeNull();
  });

  it('makes one holding a whole text', async () => {
    const get = answer(doc('plan', 'Typing'));
    expect((await createDocWith('Plan', 'Typing', 'gone', get))?.slug).toBe('plan');
    expect(get.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      body: '{"title":"Plan","text":"Typing","replaces":"gone"}',
    });
  });

  it('makes one, with a title or without', async () => {
    const get = answer(doc('untitled', ''));
    expect((await createDoc(undefined, get))?.slug).toBe('untitled');
    expect(get.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{}' });
    await createDoc('Pricing brief', get);
    expect(get.mock.calls[1][1]).toMatchObject({ body: '{"title":"Pricing brief"}' });
  });

  it('writes one by its name, and can outlive the page', async () => {
    const get = answer(doc('brief', 'Hi'));
    const info = await writeDoc('brief', 'Hi', true, get);
    expect(info).toMatchObject({ text: 'Hi' });
    expect(get).toHaveBeenCalledWith(
      '/__canvas/api/docs/brief',
      expect.objectContaining({ method: 'PUT', keepalive: true, body: '{"text":"Hi"}' }),
    );
  });

  it('says a document renamed or removed elsewhere is gone, rather than making it again', async () => {
    expect(await writeDoc('brief', 'Hi', false, answer({ error: 'not found' }, 404))).toBe('gone');
  });

  it('never asks the browser to keep a body alive past what it allows', async () => {
    const get = answer(doc('brief', 'Hi'));
    await writeDoc('brief', 'x'.repeat(KEEPALIVE_BODY), true, get);
    expect(get.mock.calls[0][1]).toMatchObject({ keepalive: false });
  });

  it('gives null for a refused write or a bad answer', async () => {
    expect(await writeDoc('brief', 'Hi', false, answer({ error: 'too big' }, 413))).toBeNull();
    expect(await writeDoc('brief', 'Hi', false, answer({ slug: 'NOPE', text: 'x' }))).toBeNull();
  });
});

describe('withDocInfo', () => {
  const info = (slug: string, text: string) => ({ slug, text }) as DocInfo;
  it('replaces the one of the same name in place, or adds it', () => {
    const list = [info('a', '1'), info('b', '2')];
    expect(withDocInfo(list, info('a', '3')).map((d) => d.text)).toEqual(['3', '2']);
    expect(withDocInfo(list, info('c', '4')).map((d) => d.slug)).toEqual(['a', 'b', 'c']);
  });
});

describe('one document', () => {
  it('reads one, or null when it is gone', async () => {
    const get = answer(doc('brief', '# Brief'));
    expect((await readDoc('brief', get))?.title).toBe('Brief');
    expect(get).toHaveBeenCalledWith('/__canvas/api/docs/brief');
    expect(await readDoc('brief', answer({ error: 'not found' }, 404))).toBeNull();
  });

  it('renames one after its title, giving it under its new name', async () => {
    const get = answer(doc('pricing-brief', '---\ntitle: Pricing brief\n---\n'));
    expect((await renameDocFile('untitled', 'Pricing brief', undefined, get))?.slug).toBe('pricing-brief');
    expect(get.mock.calls[0][0]).toBe('/__canvas/api/docs/untitled/rename');
    expect(get.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      keepalive: true,
      body: '{"title":"Pricing brief"}',
    });
    // The typing goes in the same request, written first by the server.
    const withTyping = answer(doc('pricing-brief', 'Typed'));
    await renameDocFile('untitled', 'Pricing brief', 'Typed', withTyping);
    expect(withTyping.mock.calls[0][1]).toMatchObject({ body: '{"title":"Pricing brief","text":"Typed"}' });
    expect(await renameDocFile('untitled', 'X', undefined, answer({ error: 'taken' }, 409))).toBeNull();
  });
});

describe('following the docs event', () => {
  const at = (slug: string, updatedAt: string) => ({ slug, updatedAt }) as DocInfo;
  const list = [at('a', '1'), at('b', '1')];

  it('fetches only documents it has not got, or has an older copy of', () => {
    expect(
      staleDocs(list, [
        { slug: 'a', updatedAt: '1' },
        { slug: 'b', updatedAt: '2' },
        { slug: 'c', updatedAt: '1' },
      ]),
    ).toEqual(['b', 'c']);
  });

  it('drops documents no longer listed, keeping the rest as they are', () => {
    const kept = withListedDocs(list, [{ slug: 'b', updatedAt: '9' }]);
    expect(kept).toEqual([list[1]]);
    expect(
      withListedDocs(list, [
        { slug: 'a', updatedAt: '1' },
        { slug: 'b', updatedAt: '1' },
      ]),
    ).toBe(list);
  });
});

describe('movedDoc', () => {
  const info = (slug: string, updatedAt: string) => ({ slug, text: slug, updatedAt }) as DocInfo;
  const stamp = (slug: string, updatedAt: string) => ({ slug, updatedAt });

  it('reads one name gone and one new at the same time as a rename', () => {
    const list = [info('untitled', 't1'), info('other', 't2')];
    expect(movedDoc(list, [stamp('plan', 't1'), stamp('other', 't2')])).toEqual({ from: list[0], to: 'plan' });
  });

  it('reads nothing into a change that is not clearly one rename', () => {
    const list = [info('a', 't1'), info('b', 't2')];
    expect(movedDoc(list, [stamp('a', 't1'), stamp('b', 't2')])).toBeNull();
    expect(movedDoc(list, [stamp('b', 't2'), stamp('c', 't9')])).toBeNull();
    expect(movedDoc(list, [stamp('c', 't1'), stamp('d', 't2')])).toBeNull();
    expect(movedDoc(list, [stamp('b', 't2')])).toBeNull();
  });
});
