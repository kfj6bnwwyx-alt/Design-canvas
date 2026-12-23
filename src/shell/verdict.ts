// What a check of an applied edit comes to: verified, failed, or left Applied because nothing on the board can show
// whether it landed (a class under a variant is what the screens show, or the reload the check made took the element
// away).

import type { Finding } from './reloadForCheck.ts';
import { NO_SCREEN_SHOWS_BASE } from './variantOverride.ts';

/** What an applied edit's row says when the check's own reload closed what its element was in. */
export const LOST_TO_RELOAD =
  'The canvas reloaded the page to check this, and the element was gone after it: a dialog or menu opened by a click closes when its page reloads. Open it again and the edit is checked.';

/** The same where the reload was the app's or the dev server's own, after the apply. */
export const LOST_TO_APP_RELOAD =
  'The page reloaded after the apply, and the element was gone after it: a dialog or menu opened by a click closes when its page reloads. Open it again and the edit is checked.';

/** Or a component drawn again with no load, which starts its state over. */
export const LOST_TO_UPDATE =
  'The app updated the page after the edit was sent, and the dialog or menu it was in closed with it. Open it again and the edit is checked.';

export type Verdict =
  | { kind: 'verified' }
  | { kind: 'failed'; problems: string[] }
  /** Left Applied, with why; `missing` is one to look for again, in the screens that lost it. */
  | { kind: 'held'; reason: string; missing: boolean };

export interface Checked {
  /** What's wrong after all the looking; a `hidden` one is a value a variant's class holds. */
  found: readonly Finding[];
  /** How many values (a property in a screen) the check expected. */
  expected: number;
  /** The screens the check reloaded, and what was wrong before it did. */
  reloaded: readonly string[];
  before: readonly Finding[];
  /** The screens whose pages reloaded by themselves after the apply, with the element on them as they went. */
  departed?: readonly string[];
  /** Where the element was in a dialog or menu and the page took an update of the code since the edit was sent. */
  updated?: readonly string[];
}

/** Whether a screen's element went away with the check's own reload: there before it, not after. */
const lostToCheck = (f: Finding, { reloaded, before }: Checked) =>
  !!f.missing && reloaded.includes(f.frameId) && !before.some((b) => b.frameId === f.frameId && b.missing);

/** Or with a reload of the app's own: there as that page went, gone on the one that came. */
const lostToApp = (f: Finding, { departed }: Checked) => !!f.missing && !!departed?.includes(f.frameId);

/** Or with a hot update, which closes a layer in the page without loading it. */
const lostToUpdate = (f: Finding, { updated }: Checked) => !!f.missing && !!updated?.includes(f.frameId);

/** Why every wrong thing is an element a reload took, in the words for the row; null when one is something else. */
function lostReason(wrong: readonly Finding[], checked: Checked): string | null {
  if (!wrong.every((f) => lostToCheck(f, checked) || lostToApp(f, checked) || lostToUpdate(f, checked))) return null;
  if (wrong.every((f) => lostToCheck(f, checked))) return LOST_TO_RELOAD;
  return wrong.some((f) => lostToApp(f, checked)) ? LOST_TO_APP_RELOAD : LOST_TO_UPDATE;
}

export function verdictOf(checked: Checked): Verdict {
  const wrong = checked.found.filter((f) => !f.hidden);
  if (!wrong.length) {
    const hidden = checked.found.length;
    return hidden > 0 && hidden >= checked.expected
      ? { kind: 'held', reason: NO_SCREEN_SHOWS_BASE, missing: false }
      : { kind: 'verified' };
  }
  const lost = lostReason(wrong, checked);
  if (lost) return { kind: 'held', reason: lost, missing: true };
  return { kind: 'failed', problems: [...new Set(wrong.map((f) => f.problem))] };
}
