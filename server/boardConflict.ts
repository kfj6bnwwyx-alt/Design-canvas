// Whether a tab's save would overwrite a board someone else saved after the tab loaded it (SPEC.md "Saved board").
// A tab sends `base`, the stamp of the save it built on; the board on disk is newer when its stamp is another.

import { isDeepStrictEqual } from 'node:util';
import { isObject } from '../src/shared/guards.ts';
import { boardSays } from './boardStamp.ts';

/**
 * The saved board's stamp when a save built on `base` would overwrite a newer one, else null. A save with no `base` at
 * all comes from something that doesn't track stamps (a script), and a board with no stamp (one from before they were
 * kept) can't be told apart from the tab's own, so neither is a conflict, and nor is a board that says what the saved
 * one says, whichever page saved it: nothing would be overwritten.
 */
export function boardConflict(saved: unknown, body: Record<string, unknown>): number | null {
  if (!('base' in body) || !isObject(saved)) return null;
  const stamp = saved.savedAt;
  if (typeof stamp !== 'number' || body.base === stamp) return null;
  const { base: _base, force: _force, unhid: _unhid, ...sent } = body;
  return isDeepStrictEqual(JSON.parse(boardSays(sent)), JSON.parse(boardSays(saved))) ? null : stamp;
}
