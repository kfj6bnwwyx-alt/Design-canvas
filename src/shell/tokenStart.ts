// Where a token edit starts from: what the page declares the token as, and what it computes to, at the moment of the
// change (SPEC.md, "Tokens"). Plain function; useTokens.ts holds the state it reads.

import type { LiveToken } from '../shared/tokens.ts';

export interface TokenStart {
  from: string;
  computed: string;
}

interface Facts {
  /** What the panel last read of the token from a screen, if it listed it. */
  seen: LiveToken | undefined;
  /** The text of the declaration in force (a theme's, while it applies), when the screen could say; else `seen`'s own. */
  declaration?: string;
  /** What the token's row has as the page's own value, when the page didn't list it. */
  original: string;
  /** The value of the token's edit that was verified, when the last one was: the page declares that now. */
  verifiedTo: string | undefined;
  /** What the verified edit's value computes to, when that isn't its text (a reference); else the text stands for both. */
  verifiedValue?: string;
  /** The panel's read was taken after the edit's state last changed, so it shows the page as it is now. */
  fresh: boolean;
}

/**
 * The declaration and computed value a change starts from. Read from the page, except right after an edit verified and
 * before the panel has read the page again: that read was taken with the old declaration, so the verified edit's own
 * value stands for what the page declares now.
 */
export function tokenStart({ seen, declaration, original, verifiedTo, verifiedValue, fresh }: Facts): TokenStart {
  if (verifiedTo !== undefined && !fresh) return { from: verifiedTo, computed: verifiedValue ?? verifiedTo };
  return { from: seen ? (declaration ?? seen.declared ?? seen.value) : original, computed: seen?.value ?? original };
}
