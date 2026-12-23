// A token the page declares again inside a media query (SPEC.md, "Tokens"): `@media (min-width: 768px) { :root { --gap: 2rem } }`.
// Which conditions do, and what is declared under each, so the panel can show the token's value there. Read, never edited.

import { couldNameBody } from '../shared/rootSelector.ts';
import {
  isMediaCondition,
  isRootSelector,
  isTokenName,
  isTokenValue,
  MAX_MEDIA,
  type MediaValue,
} from '../shared/tokens.ts';
import { matchesBody } from './bodyTokens.ts';
import { sheetsOf } from './tokenSheets.ts';

/** The most rules one look goes through. */
const MAX_RULES = 20_000;
/** Media queries inside media queries, as far as the condition is followed. */
const MAX_DEPTH = 3;

/** What one rule declares a token as under a condition. Null for a value that can't be said. */
interface Declared {
  selector: string;
  text: string | null;
  /** Neither `!important` nor in a layer: of two such rules with one selector, the later is in force. */
  plain: boolean;
}

/** Where a rule stands: the media queries around it, and whether anything else (`@supports`, `@layer`) is. */
interface Around {
  conditions: string[];
  /** Under `@supports` or `@container`, which may not hold when the query does. */
  guarded: boolean;
  layered: boolean;
}

interface Look {
  doc: Document;
  rules: number;
  /** For each token, what is declared under each condition, in the order the conditions come. */
  found: Map<string, Map<string, Declared>>;
}

/** What two rules under one condition come to: the same text, or the later of two that only their order decides between. */
function together(before: Declared, after: Declared): Declared {
  if (before.text === after.text) return before;
  if (before.text !== null && before.plain && after.plain && before.selector === after.selector) return after;
  return { ...after, text: null };
}

function note(look: Look, name: string, condition: string, declared: Declared): void {
  if (!isMediaCondition(condition)) return;
  const under = look.found.get(name) ?? new Map<string, Declared>();
  const before = under.get(condition);
  if (before) under.set(condition, together(before, declared));
  else if (under.size < MAX_MEDIA) under.set(condition, declared);
  if (under.size) look.found.set(name, under);
}

function declaredNames(style: CSSStyleDeclaration): string[] {
  return Array.from({ length: style.length }, (_, i) => style.item(i)).filter(isTokenName);
}

/** The declaration of one token in a rule; its text only where the rule reaches the page once the query holds. */
function declaredIn(rule: CSSStyleRule, name: string, around: Around, look: Look): Declared {
  const selector = rule.selectorText.trim();
  const text = rule.style.getPropertyValue(name).trim();
  const reaches = !around.guarded && (isRootSelector(selector) || matchesBody(look.doc, selector));
  return {
    selector,
    text: reaches && isTokenValue(text) ? text : null,
    plain: !around.layered && rule.style.getPropertyPriority(name) !== 'important',
  };
}

/** What a style rule inside a media query declares on the root or the body. */
function noteRootRule(rule: CSSStyleRule, around: Around, look: Look): void {
  const selector = rule.selectorText.trim();
  if (around.conditions.length === 0 || !(isRootSelector(selector) || couldNameBody(selector))) return;
  for (const name of declaredNames(rule.style))
    note(look, name, around.conditions.join(' → '), declaredIn(rule, name, around, look));
}

/** Where the rules inside a grouping rule stand; null when it is too deep to follow. */
function within(rule: CSSGroupingRule, around: Around): Around | null {
  if (!('media' in rule)) return 'conditionText' in rule ? { ...around, guarded: true } : { ...around, layered: true };
  if (around.conditions.length >= MAX_DEPTH) return null;
  return { ...around, conditions: [...around.conditions, (rule as CSSMediaRule).media.mediaText.trim()] };
}

function visit(rules: CSSRuleList, around: Around, look: Look): void {
  for (const rule of Array.from(rules)) {
    if (look.rules-- <= 0) return;
    if ('selectorText' in rule) noteRootRule(rule as CSSStyleRule, around, look);
    else if ('cssRules' in rule) {
      const inner = within(rule as CSSGroupingRule, around);
      if (inner) visit((rule as CSSGroupingRule).cssRules, inner, look);
    }
  }
}

/** The conditions a token is declared again under, and the text declared under those where it can be said. */
export interface TokenMedia {
  media: string[];
  mediaValues?: MediaValue[];
}

function told(under: Map<string, Declared>): TokenMedia {
  const mediaValues = Array.from(under).flatMap(([media, { text }]) =>
    text === null ? [] : [{ media, declared: text }],
  );
  return { media: Array.from(under.keys()), ...(mediaValues.length && { mediaValues }) };
}

/** For each token a root rule inside a media query declares, the conditions of the queries (an outer one, then an inner, joined by `→`), at most `MAX_MEDIA` each, with what is declared there. */
export function mediaDeclarations(doc: Document): Map<string, TokenMedia> {
  const look: Look = { doc, rules: MAX_RULES, found: new Map() };
  for (const sheet of sheetsOf(doc)) {
    try {
      visit(sheet.cssRules, { conditions: [], guarded: false, layered: false }, look);
    } catch {
      // Not readable (another origin's, or still loading): left as the page's own business.
    }
  }
  return new Map(Array.from(look.found, ([name, under]) => [name, told(under)]));
}
