// What a check of an applied edit comes to: verified, failed, or left Applied because nothing on the board can show
// whether it landed (a class under a variant is what the screens show).

import type { Finding } from './reloadForCheck.ts';
import { NO_SCREEN_SHOWS_BASE } from './variantOverride.ts';

export type Verdict =
  | { kind: 'verified' }
  | { kind: 'failed'; problems: string[] }
  /** Left Applied, with why. */
  | { kind: 'held'; reason: string };

export interface Checked {
  /** What's wrong after all the looking; a `hidden` one is a value a variant's class holds. */
  found: readonly Finding[];
  /** How many values (a property in a screen) the check expected. */
  expected: number;
}

export function verdictOf({ found, expected }: Checked): Verdict {
  const wrong = found.filter((f) => !f.hidden);
  if (wrong.length) return { kind: 'failed', problems: [...new Set(wrong.map((f) => f.problem))] };
  return found.length > 0 && found.length >= expected
    ? { kind: 'held', reason: NO_SCREEN_SHOWS_BASE }
    : { kind: 'verified' };
}
