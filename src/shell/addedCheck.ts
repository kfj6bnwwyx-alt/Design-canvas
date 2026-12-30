// Checking that a token the project didn't have was added (docs/plan-controls-step-4.md): the open pages that declare
// it are asked as for any token; where none does, the project's stylesheets are.

import type { Edit } from '../shared/edit.ts';
import { type LiveToken, type TokenDeclaration, tokenUse } from '../shared/tokens.ts';
import { sendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import type { Finding } from './reloadForCheck.ts';
import { sameTokenValue } from './tokenValues.ts';
import { tokenDifferences } from './tokenVerify.ts';

export const NOT_ON_PAGE = 'no open page declares it yet';

export const ADDED_UNUSED = 'Added. No open page uses it yet.';

/** Not wrong, only unseen: the canvas reads some of a project's sheets, and Claude may have written another. */
export const NOT_FOUND = 'Not found in the stylesheets the canvas reads. Open a page that uses it to check it.';

/**
 * Whether only the canvas's preview shows a new token: it verified against the stylesheets with no page using it, which
 * a build may leave out of its CSS (Tailwind 4 does), and no page has declared it since.
 */
export function shownByPreview(t: TrackedEdit, sent: Edit | undefined, declared: (name: string) => boolean): boolean {
  const token = t.edit.token;
  if (!token?.added || sendState(t, sent) !== 'verified') return false;
  return sent?.reason === ADDED_UNUSED && !declared(token.name);
}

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
  | { kind: 'wait'; reason?: string };

/** A reference is asked for by the token it names, however its `var()` is spaced or what it falls back to. */
function declaresIt(want: string, value: string): boolean {
  const target = tokenUse(want, true)?.name;
  return target ? tokenUse(value, true)?.name === target : sameTokenValue(want, value);
}

export function addedVerdict(
  { name, want }: Want,
  page: string[] | null,
  declared: readonly TokenDeclaration[] | null,
): AddedVerdict {
  if (page) return page.length ? { kind: 'failed', reason: page.join('; ') } : { kind: 'verified' };
  if (!declared) return { kind: 'wait' };
  // Only the root's own declaration is what was asked for; a theme's or a query's says nothing of it.
  const files = declared.filter((d) => !d.where);
  if (files.some((f) => declaresIt(want, f.value))) return { kind: 'verified', reason: ADDED_UNUSED };
  const [other] = files;
  if (!other) return { kind: 'wait', reason: NOT_FOUND };
  return { kind: 'failed', reason: `${name}: wanted ${want}, declared as ${other.value} in ${other.file}` };
}
