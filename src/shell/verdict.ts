// What a check of an applied edit comes to: verified, failed, or left Applied because nothing on the board can show
// whether it landed (a class under a variant is what the screens show, or the reload the check made took the element
// away).

import type { Finding } from './reloadForCheck.ts';
import { NO_SCREEN_SHOWS_BASE } from './variantOverride.ts';

/** What an applied edit's row says when the check's own reload closed what its element was in. */
export const LOST_TO_RELOAD =
  'The canvas reloaded the page to check this, and the element was gone after it: a dialog or menu opened by a click closes when its page reloads. Open it again and the edit is checked.';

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
}

/** Whether a screen's element went away with the check's own reload: there before it, not after. */
const lostToReload = (f: Finding, { reloaded, before }: Checked) =>
  !!f.missing && reloaded.includes(f.frameId) && !before.some((b) => b.frameId === f.frameId && b.missing);

export function verdictOf(checked: Checked): Verdict {
  const wrong = checked.found.filter((f) => !f.hidden);
  if (!wrong.length) {
    const hidden = checked.found.length;
    return hidden > 0 && hidden >= checked.expected
      ? { kind: 'held', reason: NO_SCREEN_SHOWS_BASE, missing: false }
      : { kind: 'verified' };
  }
  if (wrong.every((f) => lostToReload(f, checked))) return { kind: 'held', reason: LOST_TO_RELOAD, missing: true };
  return { kind: 'failed', problems: [...new Set(wrong.map((f) => f.problem))] };
}
