// When a page has finished arriving, so nothing holds or pictures it part-way (SPEC.md, "Held motion" and "Last-seen
// snapshots"). A page's own load, its fonts and pictures, and the entrance effects it plays as it comes in all take
// time, and a screen nobody is using must let them finish: what is held is motion that would never end, and what is
// pictured is the page as it shows once it's there. Like a picture taken by the server (server/pageRest.ts) it is
// bounded: a page still moving at `ARRIVE_CAP` moves for good, and is held and pictured as it is.

/** The least a page is given after its load event to draw itself in, in ms. */
export const ARRIVE_MIN = 1500;
/** The most: past it a page counts as arrived whatever it is still doing, so one that never settles isn't waited for. */
export const ARRIVE_CAP = 5000;

/** What a look at the page found. */
export interface Arrival {
  /** The document has fired its load event. */
  loaded: boolean;
  /** Animations and transitions running that will end (an endless one is left out), delayed ones included. */
  running: number;
  fontsLoading: boolean;
  /** Pictures on the page that haven't arrived. */
  imagesPending: number;
}

/**
 * Whether a page's frames may be held: it loaded `sinceLoad` ms ago and its frames have run for `ranFor` ms (null: none
 * has; undefined: there is nothing to ask, a page whose frames aren't the canvas's). An entrance that runs on frames
 * can't be told from a loop until it ends (a loop and a counting-up look alike), so they wait for the whole of the cap,
 * counted from the frames the browser delivered: a screen it doesn't draw has run none, whenever the page loaded.
 */
export function framesMayHold(loaded: boolean, sinceLoad: number, ranFor?: number | null): boolean {
  if (!loaded || sinceLoad < ARRIVE_CAP) return false;
  return ranFor === undefined || (ranFor !== null && ranFor >= ARRIVE_CAP);
}

/** Whether a page that loaded `sinceLoad` ms ago and looks like `a` has arrived, for a snapshot of it. */
export function hasArrived(a: Arrival, sinceLoad: number): boolean {
  if (!a.loaded) return false;
  if (sinceLoad >= ARRIVE_CAP) return true;
  return sinceLoad >= ARRIVE_MIN && a.running === 0 && !a.fontsLoading && a.imagesPending === 0;
}

/** Whether an animation will end: a transition, or a CSS animation that isn't endless. */
const ends = (a: Animation): boolean => a.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY;

/** Pictures the page asked for that have not come yet: eager ones only, since a lazy one waits for a scroll. */
function pendingImages(doc: Document): number {
  let n = 0;
  for (const img of doc.images) if (!img.complete && img.loading !== 'lazy') n++;
  return n;
}

/** Look at the page now. */
export function lookAtArrival(doc: Document): Arrival {
  let running = 0;
  for (const a of doc.getAnimations()) if ((a.playState === 'running' || a.pending) && ends(a)) running++;
  return {
    loaded: doc.readyState === 'complete',
    running,
    fontsLoading: doc.fonts ? doc.fonts.status === 'loading' : false,
    imagesPending: pendingImages(doc),
  };
}

/** When the page's load event ended, in its own `performance.now()` time (`clock`), or null before it or where there's no timing to ask. */
export function loadedAt(clock: Performance = performance): number | null {
  const nav = clock.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!nav) return 0;
  return nav.loadEventEnd > 0 ? nav.loadEventEnd : null;
}

/** Whether this page, as it is now, has arrived. */
export function pageArrived(doc: Document = document): boolean {
  const at = loadedAt();
  if (at === null) return false;
  return hasArrived(lookAtArrival(doc), performance.now() - at);
}
