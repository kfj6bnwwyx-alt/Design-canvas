// A token the page declares again inside a media query (SPEC.md, "Tokens"): `@media (min-width: 768px) { :root { --gap: 2rem } }`.
// Only which conditions do, so the panel can say the token has another value at some widths; the value isn't read or edited.

import { couldNameBody } from '../shared/rootSelector.ts';
import { isMediaCondition, isRootSelector, isTokenName, MAX_MEDIA } from '../shared/tokens.ts';
import { sheetsOf } from './tokenSheets.ts';

/** The most rules one look goes through. */
const MAX_RULES = 20_000;
/** Media queries inside media queries, as far as the condition is followed. */
const MAX_DEPTH = 3;

interface Look {
  rules: number;
  found: Map<string, string[]>;
}

function note(look: Look, name: string, condition: string): void {
  if (!isTokenName(name) || !isMediaCondition(condition)) return;
  const list = look.found.get(name) ?? [];
  if (!list.includes(condition) && list.length < MAX_MEDIA) list.push(condition);
  look.found.set(name, list);
}

function declaredNames(style: CSSStyleDeclaration): string[] {
  return Array.from({ length: style.length }, (_, i) => style.item(i)).filter(isTokenName);
}

/** What a style rule inside a media query declares on the root or the body. */
function noteRootRule(rule: CSSStyleRule, conditions: string[], look: Look): void {
  const selector = rule.selectorText.trim();
  if (conditions.length === 0 || !(isRootSelector(selector) || couldNameBody(selector))) return;
  for (const name of declaredNames(rule.style)) note(look, name, conditions.join(' → '));
}

/** The conditions a grouping rule adds: a media query's, or none for `@supports` and `@layer`; null when it is too deep to follow. */
function conditionsWithin(rule: CSSGroupingRule, conditions: string[]): string[] | null {
  if (!('media' in rule)) return conditions;
  return conditions.length >= MAX_DEPTH ? null : [...conditions, (rule as CSSMediaRule).media.mediaText.trim()];
}

function visit(rules: CSSRuleList, conditions: string[], look: Look): void {
  for (const rule of Array.from(rules)) {
    if (look.rules-- <= 0) return;
    if ('selectorText' in rule) noteRootRule(rule as CSSStyleRule, conditions, look);
    else if ('cssRules' in rule) {
      const inner = conditionsWithin(rule as CSSGroupingRule, conditions);
      if (inner) visit((rule as CSSGroupingRule).cssRules, inner, look);
    }
  }
}

/** For each token a root rule inside a media query declares, the conditions of the queries (an outer one, then an inner, joined by `→`), at most `MAX_MEDIA` each. */
export function mediaDeclarations(doc: Document): Map<string, string[]> {
  const look: Look = { rules: MAX_RULES, found: new Map() };
  for (const sheet of sheetsOf(doc)) {
    try {
      visit(sheet.cssRules, [], look);
    } catch {
      // Not readable (another origin's, or still loading): left as the page's own business.
    }
  }
  return look.found;
}
