// What the person is told while the board's save keeps failing (`useSaveRetry`, `useSavedBoard`).

/** Failed saves in a row before anything is said: one is a blip the retry covers, two is worth a line. */
export const SAY_AFTER = 2;

const NOT_SAVED = "The board isn't being saved to the project. The canvas is trying again.";
const KEPT = 'Your changes are kept in this browser meanwhile.';
const NOT_KEPT = "This browser can't keep them meanwhile, so leave this tab open.";

/**
 * What to say after `failures` saves in a row didn't land, or null for nothing. `held` is whether browser storage took
 * the board when the last one failed: only then is it kept anywhere else. `waiting` is whether a save is still wanted:
 * a board gone back to what the project holds (an undo, another tab's board taken) has nothing left to send, and one
 * waiting on the person's choice isn't being tried.
 */
export function saveNotice(failures: number, held: boolean, waiting: boolean): string | null {
  if (failures < SAY_AFTER || !waiting) return null;
  return `${NOT_SAVED} ${held ? KEPT : NOT_KEPT}`;
}
