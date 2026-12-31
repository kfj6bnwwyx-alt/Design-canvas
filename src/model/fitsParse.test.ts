import { describe, expect, it } from 'vitest';
import { fitsOfScreens, withSavedFits } from '../shell/savedFits.ts';
import { FITS_VERSION, MAX_FITS, MAX_FITS_BYTES, parseFitMap, parseSavedFits, savedFitsText } from './fitsParse.ts';

describe('parseFitMap', () => {
  it('keeps a page height in limits, and a page that sizes itself to its window', () => {
    expect(
      parseFitMap({
        a: { path: '/', height: 469.4 },
        b: { path: '/long', height: 9000, full: 13_716 },
        c: { path: '/win', height: null },
        d: { path: '/tiny', height: 20 },
      }),
    ).toEqual({
      a: { path: '/', height: 469 },
      b: { path: '/long', height: 9000, full: 13_716 },
      c: { path: '/win', height: null },
      d: { path: '/tiny', height: 200 },
    });
  });

  it('drops what is not a fit, one by one', () => {
    expect(
      parseFitMap({
        ok: { path: '/', height: 500 },
        'not an id': { path: '/', height: 500 },
        nopath: { height: 500 },
        offsite: { path: '//evil.example/', height: 500 },
        nan: { path: '/', height: Number.NaN },
        text: { path: '/', height: '500' },
        nothing: null,
      }),
    ).toEqual({ ok: { path: '/', height: 500 } });
  });

  it('reads nothing from what is not an object, and cuts a long map', () => {
    expect(parseFitMap(null)).toEqual({});
    expect(parseFitMap([1, 2])).toEqual({});
    const many = Object.fromEntries(
      Array.from({ length: MAX_FITS + 50 }, (_, i) => [`s${i}`, { path: '/', height: 300 }]),
    );
    expect(Object.keys(parseFitMap(many))).toHaveLength(MAX_FITS);
  });
});

describe('the project file', () => {
  const fits = { a: { path: '/', height: 469 } };

  it('is written and read back', () => {
    const text = savedFitsText(fits);
    expect(text && JSON.parse(text)).toEqual({ version: FITS_VERSION, fits });
    expect(parseSavedFits(text && JSON.parse(text))).toEqual(fits);
  });

  it('holds nothing of another version, and writes nothing for no fits or too many bytes', () => {
    expect(parseSavedFits({ version: 99, fits })).toEqual({});
    expect(parseSavedFits('x')).toEqual({});
    expect(savedFitsText({})).toBeNull();
    const long = { a: { path: `/${'x'.repeat(2000)}`, height: 300 } };
    const big = Object.fromEntries(Array.from({ length: MAX_FITS }, (_, i) => [`s${i}`, long.a]));
    expect(JSON.stringify(big).length).toBeGreaterThan(MAX_FITS_BYTES);
    expect(savedFitsText(big)).toBeNull();
  });
});

describe('what the browser and the project know', () => {
  it("lets this browser's measurement win and the project's fill in the rest", () => {
    const here = { a: { path: '/', height: 400 } };
    const project = { a: { path: '/', height: 900 }, b: { path: '/b', height: 700 } };
    expect(withSavedFits(here, project)).toEqual({ a: { path: '/', height: 400 }, b: { path: '/b', height: 700 } });
  });

  it('keeps only the fits of screens on the board', () => {
    const fits = { a: { path: '/', height: 400 }, gone: { path: '/', height: 500 } };
    expect(fitsOfScreens(fits, ['a', 'b'])).toEqual({ a: { path: '/', height: 400 } });
  });
});
