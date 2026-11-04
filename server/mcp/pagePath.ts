import { z } from 'zod';
import { isPath } from '../../src/shared/paths.ts';

/** A page on the app, as a tool's input. The server fetches these, so one that leaves the app must not get through. */
export const pagePath = () => z.string().min(1).refine(isPath, 'A path on the app, starting with a single /');

/**
 * A page that gets loaded because a tool was called. For a run a query or hash is refused: a run reads files without
 * asking, and an address is how what it read would get to the app's log, or to anything a page reports its address to.
 */
export const pageToLoad = (run: boolean) =>
  pagePath().refine(
    (page) => !run || !/[?#]/.test(page),
    "A page with no ? or #: from the board, what's in an address could carry what you've read.",
  );
