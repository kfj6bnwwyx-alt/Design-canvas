// A token the page declares on its body (SPEC.md, "Tokens"): `body { --x }`, `body.night { --x }`. The body's own
// declaration is what its content uses, over anything on the root, so it is read, previewed and edited on the body.
// A page's selector is only ever asked of `matches()`.

import type { ThemeDeclaration } from '../shared/tokens.ts';
import { compareWeight, matchedWeight, splitList } from './specificity.ts';

/** Whether the body matches a rule's selector for the body's sake: `*` reaches every element, so it says nothing of it. */
export function matchesBody(doc: Document, selector: string): boolean {
  try {
    return !!doc.body && !splitList(selector).includes('*') && doc.body.matches(selector);
  } catch {
    return false;
  }
}

/** Selectors from the weakest on the body to the strongest, those of one weight left in the order given. */
export function byBodyWeight(doc: Document, selectors: readonly string[]): string[] {
  const { body } = doc;
  if (!body) return [...selectors];
  return [...selectors].sort((a, b) => compareWeight(matchedWeight(body, a), matchedWeight(body, b)));
}

/** The body's rule in force for a token among these selectors: the strongest the body matches now. */
export const bodyWinner = (doc: Document, selectors: readonly string[]): string | undefined =>
  byBodyWeight(
    doc,
    selectors.filter((s) => matchesBody(doc, s)),
  ).at(-1);

/** A token's declarations in the order the page applies them: the root's themes as they come, then the body's by weight. */
export function byBodyCascade(doc: Document, list: ThemeDeclaration[]): ThemeDeclaration[] {
  const onBody = list.filter((t) => t.body);
  const order = byBodyWeight(
    doc,
    onBody.map((t) => t.selector),
  );
  return [...list.filter((t) => !t.body), ...order.flatMap((s) => onBody.filter((t) => t.selector === s))];
}
