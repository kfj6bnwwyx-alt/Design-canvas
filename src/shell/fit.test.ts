import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import {
  type Fit,
  layeredScreens,
  MAX_FOLLOWED_HEIGHT,
  nextFit,
  type Reading,
  type Seen,
  seeing,
  tiedToWindow,
  trialResult,
  withFits,
} from './fit.ts';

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

/** The fit after the readings, one after another, as a screen sees them. */
function fitAfter(path: string, readings: Reading[], start?: Fit): Fit | undefined {
  let fit = start;
  let seen: Seen | undefined;
  for (const reading of readings) {
    seen = seeing(seen, reading);
    fit = nextFit(path, fit, seen) ?? fit;
  }
  return fit;
}

const r = (height: number, viewport: number): Reading => ({ height, viewport });

describe('nextFit', () => {
  it('follows the page, in limits, ignoring rounding', () => {
    expect(fitAfter('/', [r(469, 800)])).toEqual({ path: '/', height: 469 });
    expect(fitAfter('/', [r(470, 469)], { path: '/', height: 469 })).toEqual({ path: '/', height: 469 });
    expect(fitAfter('/', [r(50, 800)])).toEqual({ path: '/', height: 200 });
  });

  it('stops following at the limit, remembering how long the page is', () => {
    const fit = fitAfter('/', [r(13_716, 800)]);
    expect(fit).toEqual({ path: '/', height: MAX_FOLLOWED_HEIGHT, full: 13_716 });
    expect(fitAfter('/', [r(13_716, MAX_FOLLOWED_HEIGHT)], fit)).toEqual(fit);
    expect(fitAfter('/', [r(15_000, 4000)], fit)?.full).toBe(15_000);
    expect(fitAfter('/', [r(900, 4000)], fit)).toEqual({ path: '/', height: 900 });
  });

  it('takes a page whose content moved with its window for tied to it, to be tried', () => {
    expect(fitAfter('/', [r(1200, 800), r(1600, 1200)])).toEqual({ path: '/', height: null });
    expect(seeing(seeing(undefined, r(1200, 800)), r(1600, 1200)).ratio).toBe(1);
  });

  it('keeps a page tied to its window at the device height, until the screen shows another page', () => {
    const tied = { path: '/', height: null };
    expect(fitAfter('/', [r(1144, 844)], tied)).toEqual(tied);
    expect(fitAfter('/', [r(1144, 844), r(1144, 844)], tied)).toEqual(tied);
    expect(fitAfter('/about', [r(600, 800)], tied)).toEqual({ path: '/about', height: 600 });
  });

  it("doesn't take the verdict back for content changing with the window standing still", () => {
    const tied = { path: '/', height: null };
    // A status line ticking over beside a window-sized block, by the recorded readings of /h/winclock.
    const ticks = [r(1439, 844), r(1409, 844), r(1439, 844), r(1409, 844), r(1439, 844), r(1409, 844)];
    expect(fitAfter('/', ticks, tied)).toEqual(tied);
  });
});

describe('seeing', () => {
  it('pairs a page that answers its window one reading late with the window it was shown before', () => {
    // Under load (recorded at 5x): the reading made at the new window height still has the old content.
    const stale = seeing(seeing(undefined, r(1283, 844)), r(1283, 1283));
    expect(stale.stale).toBe(true);
    expect(stale.ratio).toBeUndefined();
    const answered = seeing(stale, r(1722, 1283));
    expect(answered.ratio).toBe(1);
  });

  it('does not pair a reading that follows one with the content moved', () => {
    const moved = seeing(seeing(undefined, r(1283, 844)), r(1722, 1283));
    expect(moved.stale).toBe(false);
    expect(seeing(moved, r(1900, 1283)).ratio).toBeUndefined();
  });

  it('holds the answer to a window against the window before it, however late the page was', () => {
    // /h/windeb: the page sets its height 500 ms after its window resized.
    const late = seeing(seeing(seeing(undefined, r(1144, 844)), r(1144, 1144)), r(1444, 1144));
    expect(late.ratio).toBe(1);
  });
});

describe('trialResult', () => {
  // The recorded case: /h/grow on a board of 20, a reading with the screen's own resize and the page's next step in it.
  const grow = seeing(seeing(undefined, r(439, 200)), r(765, 439));
  it('sees a page that grew as the screen was resized as tied, at first: one reading is no proof', () => {
    expect(grow.ratio).toBeCloseTo(1.364, 2);
  });

  it('refutes it once the screen goes to the device height and the page grows by its own step instead', () => {
    const trial = { from: r(765, 439), ratio: grow.ratio ?? 0 };
    expect(trialResult(trial, r(765, 844))).toBe('waiting'); // the screen resized; the page hasn't moved yet
    expect(trialResult(trial, r(1091, 844))).toBe('refuted'); // 326 for 405: 0.8, not 1.36
  });

  it('confirms a page whose content follows the window again by the same ratio', () => {
    const tied = seeing(seeing(undefined, r(1340, 470)), r(2210, 1340));
    const trial = { from: r(2210, 1340), ratio: tied.ratio ?? 0 };
    expect(trialResult(trial, r(2210, 800))).toBe('waiting');
    expect(trialResult(trial, r(1670, 800))).toBe('confirmed');
  });

  it('keeps waiting while the window or the content have not moved', () => {
    const trial = { from: r(2210, 1340), ratio: 1 };
    expect(trialResult(trial, r(2210, 1340))).toBe('waiting');
    expect(trialResult(trial, r(2210, 800))).toBe('waiting');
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
