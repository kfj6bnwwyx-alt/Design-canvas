// What the tab tells about an edits file the canvas can't read while it runs (`edits-file` from the server): that the
// next change will keep it aside, and, once one has, which file it was kept as. As `keptBoard.ts` for the board.

import { isObject } from '../shared/guards.ts';
import { KEPT_EDITS } from '../shared/trackedEdits.ts';

const UNREADABLE =
  "The saved edits on disk can't be read, so this tab keeps its own list. The next change to an edit keeps that file in .canvas/ and writes this list in its place.";

/** What to say after an `edits-file` event, or null for nothing. `before` is what was being said. */
export function editsFileText(data: unknown, before: string | null): string | null {
  if (!isObject(data)) return before;
  if (data.kind === 'unreadable') return UNREADABLE;
  if (data.kind === 'readable') return before === UNREADABLE ? null : before;
  const { kept } = data;
  if (data.kind !== 'kept' || typeof kept !== 'string' || !KEPT_EDITS.test(kept)) return before;
  return `The saved edits on disk couldn't be read, so this change kept that file as ${kept} and wrote this list in its place.`;
}
