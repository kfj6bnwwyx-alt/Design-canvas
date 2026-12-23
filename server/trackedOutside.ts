// Telling an edits file changed by something other than the canvas (a git pull, a second canvas on the project) from
// the canvas's own writes, as `boardOutside.ts` does for the board (SPEC.md "Saved edits").

import { isDeepStrictEqual } from 'node:util';
import { isObject } from '../src/shared/guards.ts';
import { EDITS_VERSION } from '../src/shared/trackedEdits.ts';

/** What a look at `tracked-edits.json` found. */
export type EditsLook =
  /** The file says what the canvas last wrote or read, however it's laid out. */
  | { kind: 'same' }
  /** The file went away. Not taken as every edit discarded: the canvas keeps its list and writes it at the next save. */
  | { kind: 'gone' }
  /** Text this canvas can't read as a list of edits (half a merge, a newer canvas's): kept before a save replaces it. */
  | { kind: 'unreadable' }
  /** Someone else wrote this list. */
  | { kind: 'changed'; list: object };

/** The list in a file's text, or null when this canvas can't read it: not JSON, or not a list of a version it knows. */
export function readEditsText(text: string): object | null {
  try {
    const list: unknown = JSON.parse(text);
    return isObject(list) && list.version === EDITS_VERSION && Array.isArray(list.edits) ? list : null;
  } catch {
    return null;
  }
}

/** A list with no edits says the same as no list: the canvas keeps no file for one. */
export const hasEdits = (list: object): boolean => {
  const { edits } = list as { edits?: unknown };
  return Array.isArray(edits) && edits.length > 0;
};

/** `lastText` is the file as last written or read here, `kept` the list the canvas holds, `text` the file now. */
export function lookAtEditsFile(lastText: string | null, kept: object | null, text: string | null): EditsLook {
  if (text === lastText) return { kind: 'same' };
  if (text === null) return { kind: 'gone' };
  const list = readEditsText(text);
  if (!list) return { kind: 'unreadable' };
  const says = hasEdits(list) ? list : null;
  return isDeepStrictEqual(says, kept) ? { kind: 'same' } : { kind: 'changed', list };
}
