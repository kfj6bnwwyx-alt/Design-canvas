import { describe, expect, it } from 'vitest';
import { loadPublished } from './loadBoard.ts';

const ok = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });
const board = {
  version: 1,
  title: 'Checkout',
  publishedAt: '2026-12-01T12:00:00Z',
  board: { version: 2, frames: [{ id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  sources: {},
  threads: [],
  pins: [],
};

describe('loadPublished', () => {
  it('reads a board', async () => {
    const loaded = await loadPublished(ok(board));
    expect(loaded.status).toBe('ready');
  });

  it('asks for the file beside the page, not from the root', async () => {
    let asked = '';
    await loadPublished(async (url) => {
      asked = url;
      return { ok: false, status: 404, json: async () => ({}) };
    });
    expect(asked).toBe('./board.json');
  });

  it('says missing for a 404', async () => {
    expect(await loadPublished(async () => ({ ok: false, status: 404, json: async () => ({}) }))).toEqual({
      status: 'missing',
    });
  });

  it('says unreadable for a server error, a network failure, or something that is not a board', async () => {
    const down = { status: 'unreadable' };
    expect(await loadPublished(async () => ({ ok: false, status: 500, json: async () => ({}) }))).toEqual(down);
    expect(
      await loadPublished(async () => {
        throw new TypeError('offline');
      }),
    ).toEqual(down);
    expect(
      await loadPublished(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('not json');
        },
      })),
    ).toEqual(down);
    expect(await loadPublished(ok({ version: 9 }))).toEqual(down);
  });
});
