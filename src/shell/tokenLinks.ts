// Pointing a literal token at another (SPEC.md, "Tokens"): a colour or one-number size that the page declares as a
// value of its own gets a way to become `var(--other)`. Which rows offer it, and which tokens they offer. Whether the
// one picked can be pointed at is `referenceProblem` in tokenRefs.ts, asked when it's picked.

import { typedToken } from '../shared/tokens.ts';
import { parseField } from './fieldValue.ts';
import { choicesOf, type TokenChoice, type TokenRow } from './tokenRows.ts';

/** Whether the row's field takes only a value of its kind (a colour well, a number), so pointing it elsewhere needs a control of its own. */
export const offersLink = (row: TokenRow): boolean =>
  !row.pointsAt && (row.group === 'colors' || (row.group === 'sizes' && parseField(row.value) !== null));

/** The tokens of the same kind as the row's, but for itself: colours for a colour, one-value sizes for a size. */
export function linkChoices(row: TokenRow, rows: readonly TokenRow[]): TokenChoice[] {
  const choices = choicesOf(rows);
  const same = row.group === 'colors' ? choices.colors : choices.sizes;
  return same.filter((c) => c.name !== row.name);
}

/** Why what was typed to point a token at can't be a token's name (`--name` or `var(--name)`); null when it can. */
export const linkProblem = (typed: string): string | null =>
  typedToken(typed.trim()) ? null : 'Type a token’s name, as --name.';
