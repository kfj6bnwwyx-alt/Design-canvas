// Checking that a token edit landed (SPEC.md, "Tokens"): with its preview off, every screen is asked what it computes
// the token to, and each answer is compared with the value that was asked for.

import { type LiveToken, tokenUse } from '../shared/tokens.ts';
import type { FrameModel } from './board.ts';
import type { SendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { tokenNameOf, tokenValueOf } from './tokenEdits.ts';
import { sameTokenValue } from './tokenValues.ts';

/**
 * What is wrong with a reference: the page must declare the token as pointing at the one asked for, and must compute it
 * to what that token computes to. A literal that equals the other token's value is not a reference, so the text of the
 * declaration is asked first, then the value.
 */
function referenceDifferences(name: string, want: string, seen: LiveToken, got: readonly LiveToken[]): string[] {
  const target = tokenUse(want, true)?.name ?? '';
  const declared = seen.declared ?? seen.value;
  if (tokenUse(declared, true)?.name !== target) return [`${name}: wanted ${want}, declared as ${declared}`];
  const there = got.find((t) => t.name === target);
  if (there && !sameTokenValue(there.value, seen.value)) {
    return [`${name}: points at ${target} but computes to ${seen.value}, and ${target} is ${there.value}`];
  }
  return [];
}

/** What is wrong with one screen's report of a token: nothing (an empty list), or one sentence. */
export function tokenDifferences(name: string, want: string, got: readonly LiveToken[]): string[] {
  const seen = got.find((t) => t.name === name);
  if (!seen) return [`${name}: not declared on the page`];
  if (tokenUse(want, true)) return referenceDifferences(name, want, seen, got);
  return sameTokenValue(want, seen.value) ? [] : [`${name}: wanted ${want}, got ${seen.value}`];
}

/**
 * The screens that read a token edit back: the connected ones whose page has been seen to declare the token, variants
 * too. A screen that never reported it (a draft with its own CSS, a page on another origin, a sheet it can't read) has
 * nothing to compare and is left out. Null while there is none, so the edit waits, as an element edit does when no
 * screen shows its page.
 */
export function tokenPlan(
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  declares: (frame: FrameModel) => boolean,
): string[] | null {
  const ids = frames.filter((f) => connected[f.id] && declares(f)).map((f) => f.id);
  return ids.length ? ids : null;
}

/**
 * Whether an applied token edit is waiting with nothing to check it in: it is Claude's to have applied, and no connected
 * screen has a page seen to declare the token. An edit that is not a token's, or not applied, is never in this state,
 * and nor is one with a connected screen whose page hasn't reported its tokens yet (just opened, or loading again):
 * that page may yet declare it.
 */
export function noScreenCanCheck(
  t: TrackedEdit,
  state: SendState,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  declares: (frame: FrameModel, name: string) => boolean,
  reported: (frame: FrameModel) => boolean = () => true,
): boolean {
  const name = tokenNameOf(t);
  if (name === null || state !== 'applied') return false;
  if (frames.some((f) => connected[f.id] && !reported(f))) return false;
  return tokenPlan(frames, connected, (f) => declares(f, name)) === null;
}

/** What the waiting edit says in the list, so it doesn't seem stuck. */
export const NO_SCREEN_TO_CHECK =
  'No open screen shows a page that declares this token, so it can’t be checked. Open a screen of a page that uses it.';

/** The name and value a token edit asks for, or null for an edit that isn't one. */
export function tokenWant(t: TrackedEdit): { name: string; want: string } | null {
  const name = tokenNameOf(t);
  const want = tokenValueOf(t);
  return name !== null && want !== undefined ? { name, want } : null;
}
