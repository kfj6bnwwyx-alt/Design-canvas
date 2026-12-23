// Which design tokens are colours although their value is not one a colour well reads (SPEC.md, "Tokens"): a name the
// browser knows (`rebeccapurple`), and a bare triplet (`222 47% 11%`) that the page's stylesheets turn into a colour
// with `hsl(var(--x))`. The browser says what a name comes to; for a triplet the page's own use is the proof.

import { type TripletFn, tripletFn } from '../shared/tripletColors.ts';
import { isOwnSheet } from './embedShield.ts';
import { readUnder } from './probe.ts';

/** Keywords that are colours only by what is around them: they would resolve to the root's own colour. */
const CONTEXTUAL = /^(?:currentcolor|inherit|initial|unset|revert|revert-layer)$/i;

/** What a colour the browser knows comes to, as it computes it (`rgb(102, 51, 153)`), or null when it isn't a colour. */
export function resolveColor(doc: Document, value: string): string | null {
  const root = doc.documentElement;
  const text = value.trim();
  if (!text || CONTEXTUAL.test(text) || typeof CSS === 'undefined' || !CSS.supports('color', text)) return null;
  if (typeof root.animate !== 'function') return null;
  const color = readUnder(root, 'color', text, () => getComputedStyle(root).color);
  return color || null;
}

const USE = /\b(hsla?|rgba?|oklch|oklab|lab|lch|hwb)\(\s*var\(\s*(--[\w-]+)\s*\)/gi;

/** What a walk of the stylesheets has left to look at. */
interface Budget {
  rules: number;
}

type Found = Map<string, TripletFn | null>;

/** The function each wanted token is wrapped in, in this text; `null` for a token two different functions wrap. */
function noteUses(text: string, wanted: Set<string>, found: Found): void {
  if (!text.includes('var(--')) return;
  for (const [, fnName, name] of text.matchAll(USE)) {
    const fn = tripletFn(fnName);
    if (!fn || !wanted.has(name)) continue;
    found.set(name, found.has(name) && found.get(name) !== fn ? null : fn);
  }
}

function scanRules(rules: CSSRuleList, wanted: Set<string>, found: Found, budget: Budget): void {
  for (const rule of Array.from(rules)) {
    if (budget.rules-- <= 0) return;
    // A style rule's text holds the rules nested in it too.
    if ('style' in rule) noteUses(rule.cssText, wanted, found);
    else if ('cssRules' in rule) scanRules((rule as CSSGroupingRule).cssRules, wanted, found, budget);
  }
}

/**
 * For each of `names`, the colour function the page's readable stylesheets wrap it in (`hsl(var(--primary))`, also with
 * an alpha after it). A token wrapped in two functions, or in none, isn't in the answer.
 */
export function tripletUses(
  sheets: readonly CSSStyleSheet[],
  names: Set<string>,
  rules = 20_000,
): Map<string, TripletFn> {
  const found: Found = new Map();
  const budget: Budget = { rules };
  for (const sheet of sheets) {
    if (isOwnSheet(sheet)) continue;
    try {
      scanRules(sheet.cssRules, names, found, budget);
    } catch {
      // Not readable (another origin's without CORS): its uses aren't seen.
    }
  }
  return new Map([...found].filter((e): e is [string, TripletFn] => e[1] !== null));
}
