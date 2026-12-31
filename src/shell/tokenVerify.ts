// Checking that a token edit landed (SPEC.md, "Tokens"): with its preview off, every screen is asked what it computes
// the token to, and each answer is compared with the value that was asked for.

import type { FrameModel } from '../model/board.ts';
import { type LiveToken, tokenUse } from '../shared/tokens.ts';
import type { SendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { tokenNameOf, tokenScopeOf, tokenValueOf } from './tokenEdits.ts';
import { scopeOf, themeInForce } from './tokenScopes.ts';
import { sameTokenValue } from './tokenValues.ts';

/**
 * What is wrong with a declaration that is to be a reference: the page must declare the token as pointing at the one
 * asked for, and, where `value` is what the token computes to now, compute it to what that token computes to. A literal
 * that equals the other token's value is not a reference, so the declaration's text is asked first, then the value.
 * A declaration that is not a body rule computes from the root's value of its target, so where the body declares the
 * target again (the value listed is the body's) there is nothing to compare it with.
 */
function referenceDifferences(
  label: string,
  want: string,
  declared: string,
  value: string | null,
  got: readonly LiveToken[],
  ofBody = false,
): string[] {
  const target = tokenUse(want, true)?.name ?? '';
  if (tokenUse(declared, true)?.name !== target) return [`${label}: wanted ${want}, declared as ${declared}`];
  const there = got.find((t) => t.name === target);
  const shadowed = !ofBody && themeInForce(there)?.body;
  if (there && !shadowed && value !== null && !sameTokenValue(there.value, value)) {
    return [`${label}: points at ${target} but computes to ${value}, and ${target} is ${there.value}`];
  }
  return [];
}

/** What is wrong with a theme's declaration of a token: read from its rule, whatever theme the screen shows. */
function themeDifferences(name: string, want: string, seen: LiveToken, got: readonly LiveToken[], selector: string) {
  const label = `${name} in ${selector}`;
  const theme = seen.themes?.find((t) => t.selector === selector);
  if (!theme) return [`${label}: not declared there`];
  // The computed value is this rule's only while it is the one in force.
  if (tokenUse(want, true)) {
    const value = scopeOf(seen) === selector ? seen.value : null;
    return referenceDifferences(label, want, theme.declared, value, got, theme.body);
  }
  return sameTokenValue(want, theme.declared) ? [] : [`${label}: wanted ${want}, declared as ${theme.declared}`];
}

/**
 * What is wrong with one screen's report of a token: nothing (an empty list), or one sentence. With a `selector` it is
 * that theme's declaration that is read, whether or not the screen's page is in that theme.
 */
export function tokenDifferences(name: string, want: string, got: readonly LiveToken[], selector?: string): string[] {
  const seen = got.find((t) => t.name === name);
  if (!seen) return [`${name}: not declared on the page`];
  if (selector) return themeDifferences(name, want, seen, got, selector);
  // Where the body declares it too, what was computed is the body's, so the root's own text is what is compared.
  const covered = themeInForce(seen)?.body;
  const value = covered ? (seen.declared ?? seen.value) : seen.value;
  if (tokenUse(want, true)) {
    return referenceDifferences(name, want, seen.declared ?? seen.value, covered ? null : value, got);
  }
  return sameTokenValue(want, value) ? [] : [`${name}: wanted ${want}, got ${value}`];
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
 * that page may yet declare it. A new token is checked against the stylesheets where no page declares it, so it waits
 * for a screen only where `noStylesheets`: a deployed site's don't say what it shows.
 */
export function noScreenCanCheck(
  t: TrackedEdit,
  state: SendState,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  declares: (frame: FrameModel, name: string) => boolean,
  reported: (frame: FrameModel) => boolean = () => true,
  noStylesheets = false,
): boolean {
  const name = tokenNameOf(t);
  if (name === null || state !== 'applied' || (t.edit.token?.added && !noStylesheets)) return false;
  if (frames.some((f) => connected[f.id] && !reported(f))) return false;
  return tokenPlan(frames, connected, (f) => declares(f, name)) === null;
}

/** Whether a new token's check waits only for one of the board's screens to load: there are some, and none has. */
export const addedWaitsForAScreen = (
  t: TrackedEdit,
  state: SendState,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
): boolean => !!t.edit.token?.added && state === 'applied' && frames.length > 0 && !frames.some((f) => connected[f.id]);

export const NO_SCREEN_LOADED = 'No screen has loaded, so it can’t be checked yet.';

/** What the waiting edit says in the list, so it doesn't seem stuck. */
export const NO_SCREEN_TO_CHECK =
  'No open screen shows a page that declares this token, so it can’t be checked. Open a screen of a page that uses it.';

/** The name and value a token edit asks for, with the theme it is a declaration of, or null for an edit that isn't one. */
export function tokenWant(t: TrackedEdit): { name: string; want: string; selector?: string } | null {
  const name = tokenNameOf(t);
  const want = tokenValueOf(t);
  const selector = tokenScopeOf(t);
  return name !== null && want !== undefined ? { name, want, ...(selector && { selector }) } : null;
}
