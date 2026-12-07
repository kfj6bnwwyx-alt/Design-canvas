import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import { followFit, layeredScreens, MAX_FOLLOWED_HEIGHT, type Reading, tiedToWindow, withFits } from './fit.ts';

describe('tiedToWindow', () => {
  it('spots content that grows with the window', () => {
    // A 100vh hero with 400px below it.
    expect(tiedToWindow({ viewport: 800, height: 1200 }, { viewport: 1200, height: 1600 })).toBe(true);
    // A 50vh section with 100px below it, shrinking.
    expect(tiedToWindow({ viewport: 800, height: 500 }, { viewport: 500, height: 350 })).toBe(true);
  });

  it('leaves a page whose content stays put when the window changes', () => {
    expect(tiedToWindow({ viewport: 800, height: 469 }, { viewport: 469, height: 469 })).toBe(false);
    expect(tiedToWindow({ viewport: 800, height: 1200 }, { viewport: 1200, height: 1201 })).toBe(false);
  });

  it("doesn't blame the window for content that changed on its own", () => {
    expect(tiedToWindow(undefined, { viewport: 800, height: 900 })).toBe(false);
    expect(tiedToWindow({ viewport: 800, height: 900 }, { viewport: 800, height: 1400 })).toBe(false);
    // Data loading after the first measure: far more than the window moved, or the other way.
    expect(tiedToWindow({ viewport: 800, height: 900 }, { viewport: 900, height: 1400 })).toBe(false);
    expect(tiedToWindow({ viewport: 800, height: 300 }, { viewport: 300, height: 900 })).toBe(false);
    // An image loading in the same reading as a long page's jump to the limit.
    expect(tiedToWindow({ viewport: 800, height: 11_722 }, { viewport: 4000, height: 11_808 })).toBe(false);
  });
});

const r = (height: number, viewport: number): Reading => ({ height, viewport });

describe('followFit', () => {
  it('follows the page, in limits, ignoring rounding', () => {
    expect(followFit('/', undefined, r(469, 800))).toEqual({ path: '/', height: 469 });
    expect(followFit('/', { path: '/', height: 469 }, r(470, 469))).toBeUndefined();
    expect(followFit('/', undefined, r(50, 800))).toEqual({ path: '/', height: 200 });
  });

  it('stops following at the limit, remembering how long the page is', () => {
    const fit = followFit('/', undefined, r(13_716, 800));
    expect(fit).toEqual({ path: '/', height: MAX_FOLLOWED_HEIGHT, full: 13_716 });
    expect(followFit('/', fit, r(13_716, MAX_FOLLOWED_HEIGHT))).toBeUndefined();
    expect(followFit('/', fit, r(15_000, 4000))?.full).toBe(15_000);
    expect(followFit('/', fit, r(900, 4000))).toEqual({ path: '/', height: 900 });
  });

  it('takes a page that was sized to its window by its height, when there is one', () => {
    expect(followFit('/', { path: '/', height: null }, r(2500, 844))).toEqual({ path: '/', height: 2500 });
  });
});

describe('withFits', () => {
  const frame = (patch: Partial<FrameModel>): FrameModel => ({
    id: 'a',
    path: '/',
    device: 'Laptop',
    x: 0,
    y: 0,
    ...patch,
  });

  it('gives a fitted screen its device width and the page height', () => {
    expect(withFits([frame({})], {}, { a: { path: '/', height: 469 } })).toEqual({ a: { width: 1280, height: 469 } });
  });

  it('keeps a width mid-animation', () => {
    const sizes = { a: { width: 700, height: 800 } };
    expect(withFits([frame({})], sizes, { a: { path: '/', height: 469 } })).toEqual({ a: { width: 700, height: 469 } });
  });

  it("shows the device's height while a layer is open over the page, and the page's again when it goes", () => {
    const fits = { a: { path: '/', height: 234 } };
    expect(withFits([frame({})], {}, fits, { a: true })).toEqual({ a: { width: 1280, height: 800 } });
    expect(withFits([frame({})], {}, fits, { a: false })).toEqual({ a: { width: 1280, height: 234 } });
    expect(withFits([frame({ device: 'Mobile' })], {}, fits, { a: true }).a.height).toBe(844);
  });

  it('keeps a page taller than the device, and leaves a screen with a height of its own', () => {
    expect(withFits([frame({})], {}, { a: { path: '/', height: 1500 } }, { a: true }).a.height).toBe(1500);
    expect(withFits([frame({ height: 300 })], {}, { a: { path: '/', height: 234 } }, { a: true })).toEqual({});
  });

  it('leaves a set height, and a page that can not be fitted, alone', () => {
    expect(withFits([frame({ height: 1000 })], {}, { a: { path: '/', height: 469 } })).toEqual({});
    expect(withFits([frame({})], {}, { a: { path: '/', height: null } })).toEqual({});
  });
});

describe('layeredScreens', () => {
  const laptop = (more: Partial<FrameModel> = {}): FrameModel => ({
    id: 'a',
    path: '/',
    device: 'Laptop',
    x: 0,
    y: 0,
    ...more,
  });
  const fits = { a: { path: '/', height: 300 } };

  it('names a screen with a dialog open that shows more than its page', () => {
    expect(layeredScreens([laptop()], fits, { a: true })).toEqual({ a: true });
  });

  it('leaves out a screen with nothing open, one with a height of its own, and one whose page fills the device', () => {
    expect(layeredScreens([laptop()], fits, { a: false })).toEqual({});
    expect(layeredScreens([laptop({ height: 500 })], fits, { a: true })).toEqual({});
    expect(layeredScreens([laptop()], { a: { path: '/', height: 2000 } }, { a: true })).toEqual({});
    expect(layeredScreens([laptop()], {}, { a: true })).toEqual({});
  });
});
