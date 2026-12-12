// Finding an element a page hasn't drawn yet: an app that mounts after its document is ready has nothing to select for
// a moment, and a selection carried over from its last-seen snapshot (SPEC.md, "Last-seen snapshots") is asked for as
// soon as the page says it's ready.

/** How long a page is given to have the element, in ms, and how often it's looked for. */
export const FIND_FOR = 3000;
export const FIND_EVERY = 100;

type Timer = (run: () => void, ms: number) => unknown;

/**
 * Call `found` with what `find` returns, looking now and then every `FIND_EVERY` ms for up to `FIND_FOR` ms. Gives up
 * quietly: an element that never comes was changed beyond recognition, and there's nothing to select.
 */
export function findLater<T>(find: () => T | null, found: (value: T) => void, later: Timer = setTimeout): void {
  let waited = 0;
  const look = () => {
    const value = find();
    if (value !== null) return found(value);
    waited += FIND_EVERY;
    if (waited <= FIND_FOR) later(look, FIND_EVERY);
  };
  look();
}
