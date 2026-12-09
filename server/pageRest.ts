// When a page has come to rest. A picture of a page is taken some time after it loads, and a fixed wait was either too
// short (a route that fades in over a second was caught at a quarter of its opacity, text that arrives later wasn't
// there, and the elements recorded after the picture came from another frame) or wasted on every page that was ready.
// So the page is looked at every so often and the picture waits until nothing it is showing is still arriving:
// no animation or transition that will end is running (an endless one never ends, and is left out), no font is loading,
// no image in view is still on its way, no request is out, and nothing in the document changed for a short while. Pages
// that never get there (a carousel on a timer, a typewriter) are given up on at a cap, and still get their picture.

export interface RestOptions {
  /** How long nothing has to change, in ms. A page that waits longer than this to add something isn't waited for. */
  quiet: number;
  /** The longest to wait, in ms, whatever the page does. */
  cap: number;
  /** How often to look, in ms. */
  poll: number;
}

/**
 * A quiet page waits `quiet`, as the fixed wait it replaces did (300 ms). The cap is 4 s: a fade or slide is a second
 * or two, and a page still moving after 4 s moves for good; on a board of 20 screens that all do, it's the most this
 * can add, 80 s, where a board of quiet pages adds nothing.
 */
export const REST: RestOptions = { quiet: 300, cap: 4000, poll: 50 };

/** What a look at the page found. */
export interface RestSample {
  /** Animations and transitions running that will end. */
  running: number;
  fontsLoading: boolean;
  /** Images in the picture that haven't arrived. */
  imagesPending: number;
  /** Requests the page has out, counted by the browser, not the page. */
  requests: number;
  /** How many changes to the document there have been in all. */
  changes: number;
}

/** Whether a page that was last changed `sinceChange` ms ago, and looks like this, is at rest. */
export function atRest(sample: RestSample, sinceChange: number, { quiet }: RestOptions): boolean {
  const busy = sample.running > 0 || sample.fontsLoading || sample.imagesPending > 0 || sample.requests > 0;
  return !busy && sinceChange >= quiet;
}

export interface RestClock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const realClock: RestClock = { now: Date.now, sleep: (ms) => new Promise((done) => setTimeout(done, ms)) };

/** Look at the page until it's at rest, or the cap is up, and say which. */
export async function waitForRest(
  look: () => Promise<RestSample>,
  clock: RestClock = realClock,
  options: RestOptions = REST,
): Promise<'rest' | 'cap'> {
  const started = clock.now();
  let changes: number | undefined;
  let changedAt = started;
  for (;;) {
    const sample = await look();
    const now = clock.now();
    if (sample.changes !== changes) {
      changes = sample.changes;
      changedAt = now;
    }
    if (atRest(sample, now - changedAt, options)) return 'rest';
    if (now - started >= options.cap) return 'cap';
    await clock.sleep(options.poll);
  }
}

/**
 * What runs in the page. Strings, not functions: run through tsx a named function gets a helper the page doesn't have.
 * `watch` runs before the page's own scripts and counts every change to the document; `sample` looks at everything
 * else, for the part of the page the picture will show (`height`, in px from the top).
 */
export const restScripts = {
  watch:
    'window.__canvasRestChanges = 0; new MutationObserver(() => { window.__canvasRestChanges++; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });',
  sample: (height: number): string => `(() => {
    const ends = (a) => { const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming(); return !!t && t.endTime !== Infinity; };
    const running = document.getAnimations().filter((a) => (a.playState === 'running' || a.pending) && ends(a)).length;
    const shown = (img) => { const r = img.getBoundingClientRect(); return r.bottom > 0 && r.top < ${Number(height)} && r.right > 0 && r.left < innerWidth; };
    const imagesPending = Array.from(document.images).filter((img) => !img.complete && shown(img)).length;
    return { running, fontsLoading: document.fonts ? document.fonts.status === 'loading' : false, imagesPending, changes: window.__canvasRestChanges || 0 };
  })()`,
};
