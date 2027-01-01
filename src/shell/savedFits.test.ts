// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fits } from '../model/fit.ts';
import { fetchFits, fitsOfScreens, sendFits, withoutOtherPages, withSavedFits } from './savedFits.ts';
import { givePageKey } from './testPage.ts';

beforeEach(givePageKey);
afterEach(() => vi.unstubAllGlobals());

const answer = (ok: boolean, body: unknown = {}) => ({ ok, json: async () => body });

describe('fetchFits', () => {
  it('reads what the server has, through the saved shape', async () => {
    const fits = { a: { path: '/', height: 900 } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(true, { version: 1, fits })));
    expect(await fetchFits()).toEqual(fits);
  });

  it('is an empty map when nothing was saved or the file is another version, which is not the same as not reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(true, {})));
    expect(await fetchFits()).toEqual({});
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(answer(true, { version: 2, fits: { a: { path: '/', height: 9 } } })),
    );
    expect(await fetchFits()).toEqual({});
  });

  it('is null when the server refuses, fails, or sends what is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(false)));
    expect(await fetchFits()).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await fetchFits()).toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => Promise.reject(new SyntaxError('x')) }),
    );
    expect(await fetchFits()).toBeNull();
  });
});

describe('sendFits', () => {
  it('puts the text as JSON and says whether it landed', async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer(true));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendFits('{"version":1}')).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/__canvas/api/fits');
    expect(init).toMatchObject({ method: 'PUT', body: '{"version":1}' });
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('is false when the server refuses or cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer(false)));
    expect(await sendFits('x')).toBe(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await sendFits('x')).toBe(false);
  });
});

describe('withSavedFits', () => {
  const here: Fits = { a: { path: '/new', height: 1000 } };
  const project: Fits = { a: { path: '/old', height: 500 }, b: { path: '/b', height: 700 } };

  it("keeps this browser's measurement over the project's for the same screen and fills in the rest", () => {
    expect(withSavedFits(here, project)).toEqual({ a: here.a, b: project.b });
  });

  it("keeps this browser's measurement that could not be fitted, which is still a measurement", () => {
    const stuck: Fits = { a: { path: '/', height: null } };
    expect(withSavedFits(stuck, project).a).toEqual({ path: '/', height: null });
  });

  it('handles either side being empty without changing the other', () => {
    expect(withSavedFits({}, project)).toEqual(project);
    expect(withSavedFits(here, {})).toEqual(here);
    expect(withSavedFits({}, {})).toEqual({});
  });

  it('does not change what it was given', () => {
    withSavedFits(here, project);
    expect(project.a.path).toBe('/old');
  });
});

describe('fitsOfScreens', () => {
  const fits: Fits = { a: { path: '/', height: 1 }, b: { path: '/b', height: 2 }, c: { path: '/c', height: 3 } };

  it('keeps the screens that are on the board and drops the rest', () => {
    expect(Object.keys(fitsOfScreens(fits, ['a', 'c']))).toEqual(['a', 'c']);
  });

  it('keeps nothing for no screens, and ignores ids that have no fit', () => {
    expect(fitsOfScreens(fits, [])).toEqual({});
    expect(fitsOfScreens(fits, ['zzz'])).toEqual({});
    expect(fitsOfScreens({}, ['a'])).toEqual({});
  });

  it('is not taken in by an id from the object prototype', () => {
    expect(fitsOfScreens(fits, ['toString', '__proto__'])).toEqual({});
  });
});

describe('withoutOtherPages', () => {
  const frame = (id: string, path: string) => ({ id, path, device: 'Laptop', x: 0, y: 0 });
  const fits: Fits = { a: { path: '/tall', height: 2416 }, b: { path: '/b', height: null } };

  it('drops what was measured on another page than the screen shows now', () => {
    expect(withoutOtherPages(fits, [frame('a', '/'), frame('b', '/b')])).toEqual({ b: fits.b });
  });

  it('keeps one of the same page at another anchor, and that of a screen that is not on the board', () => {
    expect(withoutOtherPages(fits, [frame('a', '/tall#end')])).toEqual(fits);
  });
});
