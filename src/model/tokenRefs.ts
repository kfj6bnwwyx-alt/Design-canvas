// Tokens that point at other tokens (SPEC.md, "Tokens"): a declaration that is exactly `var(--other)`, and the reference
// a person types to write one. Plain functions over the text of each token's declaration, as the board has it now.

import { type LiveToken, tokenUse, typedToken } from '../shared/tokens.ts';
import type { TrackedEdit } from './edits.ts';
import { tokenNameOf, tokenScopeOf, tokenValueOf } from './tokenEdits.ts';
import { declaredInForce, scopeOf } from './tokenScopes.ts';

/** What each token is declared as on the board now: the page's text, with an edit's value over it. */
export type TokenTexts = ReadonlyMap<string, string>;

/** The token a declaration is when the whole of it is one `var(--other)` (a fallback counts as pointing there too), else null. */
export const pointsAt = (text: string | undefined): string | null =>
  text ? (tokenUse(text, true)?.name ?? null) : null;

/** The reference a person typed, `--other` or `var(--other)`, written as a declaration; null for anything else. */
export function typedReference(text: string): string | null {
  const name = typedToken(text);
  return name ? `var(${name})` : null;
}

/**
 * The declaration of each token as the board has it: the one in force in the screens (a theme's, while it applies), with
 * an edit's value over it where the edit is of that declaration.
 */
export function tokenTexts(live: readonly LiveToken[], edits: readonly TrackedEdit[]): Map<string, string> {
  const texts = new Map(live.map((t) => [t.name, declaredInForce(t)]));
  const scopes = new Map(live.map((t) => [t.name, scopeOf(t)]));
  for (const t of edits) {
    const name = tokenNameOf(t);
    const to = tokenValueOf(t);
    if (name !== null && to !== undefined && (!scopes.has(name) || scopes.get(name) === tokenScopeOf(t))) {
      texts.set(name, to);
    }
  }
  return texts;
}

/** The most steps a chain of references is followed: a longer one is a cycle or nothing a page would write. */
const MAX_CHAIN = 100;

/** The tokens from `start` on, each the one the last points at, up to the first that points at nothing or at one already seen. */
function chainFrom(start: string, texts: TokenTexts): string[] {
  const chain: string[] = [];
  for (
    let at: string | null = start;
    at && !chain.includes(at) && chain.length < MAX_CHAIN;
    at = pointsAt(texts.get(at))
  ) {
    chain.push(at);
  }
  return chain;
}

/**
 * Why `name` can't point at `target`, as a sentence for the person typing; null when it can: the page declares the
 * target (or an edit of the board does), and following it through the declarations never comes back to `name`.
 */
export function referenceProblem(name: string, target: string, texts: TokenTexts): string | null {
  if (target === name) return 'A token can’t point at itself.';
  if (!texts.has(target)) return `No token is called ${target}.`;
  const chain = chainFrom(target, texts);
  const back = chain.indexOf(name);
  if (back < 0) return null;
  const through = chain.slice(1, back);
  return `${target} follows ${name}${through.length ? ` through ${through.join(', ')}` : ''}, so that would go round in a circle.`;
}

/**
 * The value a token has on screen: its declaration followed through each token it points at, as far as the board knows
 * them, to the one that holds a value of its own. `values` is what each token computes to now (an edit's literal over
 * the page's). A token that points at nothing known stands for itself, and a chain that comes back round stops there.
 */
export function resolvedValue(
  name: string,
  texts: TokenTexts,
  values: ReadonlyMap<string, string>,
): string | undefined {
  const seen = new Set([name]);
  let at = name;
  for (let next = pointsAt(texts.get(at)); next && texts.has(next) && !seen.has(next); next = pointsAt(texts.get(at))) {
    seen.add(next);
    at = next;
  }
  return values.get(at);
}

/** What typing `typed` as `name`'s value comes to: a reference as the declaration that writes it, any other text as it stands, or why not. */
export function typedValue(name: string, typed: string, texts: TokenTexts): { to: string } | { problem: string } {
  const reference = typedReference(typed);
  const target = pointsAt(reference ?? undefined);
  if (!reference || !target) return { to: typed };
  const problem = referenceProblem(name, target, texts);
  return problem ? { problem } : { to: reference };
}
