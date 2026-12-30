// Checking that a token the project didn't have was added (docs/plan-controls-step-4.md): the open pages that declare
// it are asked as for any token; where none does, the project's stylesheets are.

import type { LiveToken, TokenDeclaration } from '../shared/tokens.ts';
import type { Finding } from './reloadForCheck.ts';
import { sameTokenValue } from './tokenValues.ts';
import { tokenDifferences } from './tokenVerify.ts';

export const NOT_ON_PAGE = 'no open page declares it yet';

export const ADDED_UNUSED = 'Added. No open page uses it yet.';

interface Want {
  name: string;
  want: string;
}

/** One screen's answer when asked for its tokens; null when it didn't answer. */
export interface ScreenTokens {
  frameId: string;
  got: LiveToken[] | null;
}

/**
 * What is wrong in the screens. Those whose page declares the token are judged, and the others say nothing of it.
 * Where none does, each is still to show it, so a page that can't update itself is loaded again.
 */
export function pageFindings({ name, want }: Want, reads: readonly ScreenTokens[]): Finding[] {
  const declaring = reads.flatMap(({ frameId, got }) => (got?.some((t) => t.name === name) ? [{ frameId, got }] : []));
  if (declaring.length) {
    return declaring.flatMap(({ frameId, got }) =>
      tokenDifferences(name, want, got).map((problem) => ({ frameId, problem })),
    );
  }
  // With no screen at all there is nothing to load again (`hidden`), only the time a page has to arrive.
  if (!reads.length) return [{ frameId: '', problem: NOT_ON_PAGE, hidden: true }];
  return reads.map(({ frameId }) => ({ frameId, problem: NOT_ON_PAGE }));
}

/** What is wrong on the pages that declare it; null where none does. */
export function pageProblems(found: readonly Finding[]): string[] | null {
  if (found.some((f) => f.problem === NOT_ON_PAGE)) return null;
  return found.map((f) => f.problem);
}

export type AddedVerdict =
  | { kind: 'verified'; reason?: string }
  | { kind: 'failed'; reason: string }
  | { kind: 'wait' };

export function addedVerdict(
  { name, want }: Want,
  page: string[] | null,
  files: readonly TokenDeclaration[] | null,
): AddedVerdict {
  if (page) return page.length ? { kind: 'failed', reason: page.join('; ') } : { kind: 'verified' };
  if (!files) return { kind: 'wait' };
  if (files.some((f) => sameTokenValue(want, f.value))) return { kind: 'verified', reason: ADDED_UNUSED };
  const [other] = files;
  const reason = other
    ? `${name}: wanted ${want}, declared as ${other.value} in ${other.file}`
    : `${name}: not found in the project’s stylesheets`;
  return { kind: 'failed', reason };
}
