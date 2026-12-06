import { describe, expect, it } from 'vitest';
import { atRest, type RestOptions, type RestSample, restScripts, waitForRest } from './pageRest.ts';

const calm: RestSample = { running: 0, fontsLoading: false, imagesPending: 0, requests: 0, changes: 0 };
const options: RestOptions = { quiet: 300, cap: 4000, poll: 50 };

/** A page whose samples come from a function of time, and a clock the waiting itself moves. */
function pageAt(sampleAt: (t: number) => Partial<RestSample>) {
  let t = 0;
  const samples: number[] = [];
  const clock = {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
    },
  };
  const sample = async () => {
    samples.push(t);
    return { ...calm, ...sampleAt(t) };
  };
  return { clock, sample, took: () => t, samples };
}

describe('atRest', () => {
  it('needs the page quiet for a while, not just quiet now', () => {
    expect(atRest(calm, 100, options)).toBe(false);
    expect(atRest(calm, 300, options)).toBe(true);
  });

  it.each([
    ['an animation running', { running: 1 }],
    ['a font still loading', { fontsLoading: true }],
    ['an image in view not here yet', { imagesPending: 2 }],
    ['a request still out', { requests: 1 }],
  ])('is not at rest with %s, however long since the page changed', (_, busy) => {
    expect(atRest({ ...calm, ...busy }, 10_000, options)).toBe(false);
  });
});

describe('waitForRest', () => {
  it('lets a quiet page go after the quiet time, so it costs about what a fixed wait did', async () => {
    const page = pageAt(() => ({}));
    const result = await waitForRest(page.sample, page.clock, options);
    expect(result).toBe('rest');
    expect(page.took()).toBeGreaterThanOrEqual(300);
    expect(page.took()).toBeLessThan(400);
  });

  it('waits out an entrance, and the text that arrives during it', async () => {
    // Fading in for 1.2 s; text arrives at 1 s, which is a change, and the page is quiet from then.
    const page = pageAt((t) => ({ running: t < 1200 ? 1 : 0, changes: t < 1000 ? 0 : 1 }));
    expect(await waitForRest(page.sample, page.clock, options)).toBe('rest');
    expect(page.took()).toBeGreaterThanOrEqual(1200);
    expect(page.took()).toBeLessThan(1000 + 300 + 2 * options.poll);
  });

  it('waits the quiet time after a change just before the entrance ends', async () => {
    const page = pageAt((t) => ({ running: t < 1200 ? 1 : 0, changes: t < 1150 ? 0 : 1 }));
    expect(await waitForRest(page.sample, page.clock, options)).toBe('rest');
    expect(page.took()).toBeGreaterThanOrEqual(1150 + 300);
  });

  it('starts the quiet time again at each change', async () => {
    const page = pageAt((t) => ({ changes: Math.floor(Math.min(t, 1000) / 200) }));
    expect(await waitForRest(page.sample, page.clock, options)).toBe('rest');
    expect(page.took()).toBeGreaterThanOrEqual(1000 + 300 - options.poll);
  });

  it('gives up at the cap on a page that never rests, so it still gets its picture', async () => {
    const page = pageAt((t) => ({ changes: Math.floor(t / 20) }));
    expect(await waitForRest(page.sample, page.clock, options)).toBe('cap');
    expect(page.took()).toBeGreaterThanOrEqual(options.cap);
    expect(page.took()).toBeLessThan(options.cap + options.poll + 1);
  });

  it('looks at the page every so often, not in a tight loop', async () => {
    const page = pageAt(() => ({ running: 1 }));
    await waitForRest(page.sample, page.clock, options);
    expect(page.samples.length).toBeLessThanOrEqual(options.cap / options.poll + 2);
  });
});

describe('restScripts', () => {
  it('count what the sample says in one script that is the same whichever page it runs in', () => {
    expect(restScripts.sample(800)).toContain('getAnimations');
    expect(restScripts.sample(800)).toContain('800');
    expect(restScripts.watch).toContain('MutationObserver');
  });
});
