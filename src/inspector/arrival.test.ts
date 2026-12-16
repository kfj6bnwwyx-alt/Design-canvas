import { describe, expect, it } from 'vitest';
import { ARRIVE_CAP, ARRIVE_MIN, type Arrival, framesMayHold, hasArrived } from './arrival.ts';

const quiet: Arrival = { loaded: true, running: 0, fontsLoading: false, imagesPending: 0 };

describe('hasArrived', () => {
  it('waits for the load event', () => {
    expect(hasArrived({ ...quiet, loaded: false }, ARRIVE_CAP * 2)).toBe(false);
  });

  it('gives a page at least ARRIVE_MIN to draw itself in', () => {
    expect(hasArrived(quiet, ARRIVE_MIN - 1)).toBe(false);
    expect(hasArrived(quiet, ARRIVE_MIN)).toBe(true);
  });

  it('waits for what will end: an animation or transition, a font, a picture', () => {
    for (const busy of [{ running: 1 }, { fontsLoading: true }, { imagesPending: 2 }]) {
      expect(hasArrived({ ...quiet, ...busy }, ARRIVE_MIN + 1000)).toBe(false);
    }
  });

  it('gives up at the cap, so a page that never settles is not waited for', () => {
    expect(hasArrived({ ...quiet, running: 3, fontsLoading: true, imagesPending: 9 }, ARRIVE_CAP)).toBe(true);
  });
});

describe('framesMayHold', () => {
  it('lets frames run for the whole of the cap after the load, since an entrance and a loop look alike until it ends', () => {
    expect(framesMayHold(false, ARRIVE_CAP * 3)).toBe(false);
    expect(framesMayHold(true, ARRIVE_CAP - 1)).toBe(false);
    expect(framesMayHold(true, ARRIVE_CAP)).toBe(true);
  });

  it('counts the cap from the frames the browser delivered: a screen it never drew has run none, however long ago it loaded', () => {
    expect(framesMayHold(true, ARRIVE_CAP * 9, null)).toBe(false);
    expect(framesMayHold(true, ARRIVE_CAP * 9, ARRIVE_CAP - 1)).toBe(false);
    expect(framesMayHold(true, ARRIVE_CAP * 9, ARRIVE_CAP)).toBe(true);
  });
});
