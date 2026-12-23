// A token a theme sets again (SPEC.md, "Tokens"): `.dark { --brand: … }` beside `:root { --brand: … }`. Which rules the
// root matches now, and what they declare, so the panel can show the theme's value and edit the theme's declaration.
// The page's selector is only ever asked of `matches()`; nothing is built from it.

import { couldNameBody, couldNameRoot } from '../shared/rootSelector.ts';
import {
  isRootSelector,
  isThemeSelector,
  isTokenName,
  isTokenValue,
  MAX_THEMES,
  type ThemeDeclaration,
} from '../shared/tokens.ts';
import { byBodyCascade, matchesBody } from './bodyTokens.ts';
import { sheetsOf } from './tokenSheets.ts';

/** The most rules one look at the page's themes goes through. */
const MAX_RULES = 20_000;
/** The most selectors one look asks the page about, whether anything but the root has them: a theme the root isn't in is told within this. */
const MAX_THEME_LOOKS = 32;

/** Whether the document's root is what a rule's selector names now; a selector the browser refuses doesn't match. */
export function matchesRoot(doc: Document, selector: string): boolean {
  try {
    return doc.documentElement.matches(selector);
  } catch {
    return false;
  }
}

/**
 * What a look at one style rule found: its selector, whether the root or the body matches it now, whether it is a rule of
 * the body's (it matches the body, or names it), and the tokens it declares.
 */
interface ThemeRule {
  selector: string;
  applies: boolean;
  body: boolean;
  declares: [name: string, text: string][];
}

function declaredBy(style: CSSStyleDeclaration): [string, string][] {
  const found: [string, string][] = [];
  for (let i = 0; i < style.length; i++) {
    const name = style.item(i);
    const text = style.getPropertyValue(name).trim();
    if (isTokenName(name) && isTokenValue(text)) found.push([name, text]);
  }
  return found;
}

/** Calls `each` for every style rule: in a layer or `@supports`, never in a media query or nested. */
function walk(rules: CSSRuleList, each: (rule: CSSStyleRule) => void, budget: { rules: number }): void {
  for (const rule of Array.from(rules)) {
    if (budget.rules-- <= 0) return;
    if ('selectorText' in rule) each(rule as CSSStyleRule);
    else if ('cssRules' in rule && !('media' in rule)) walk((rule as CSSGroupingRule).cssRules, each, budget);
  }
}

function eachThemeRule(doc: Document, visit: (rule: ThemeRule) => void): void {
  const budget = { rules: MAX_RULES };
  const each = (rule: CSSStyleRule) => {
    const selector = rule.selectorText.trim();
    if (!isThemeSelector(selector)) return;
    const onBody = matchesBody(doc, selector);
    // A root rule is the base declaration, unless it declares on the body too (`html, body`), which overrides it there.
    if (isRootSelector(selector) && !onBody) return;
    visit({
      selector,
      applies: onBody || matchesRoot(doc, selector),
      body: onBody || couldNameBody(selector),
      declares: declaredBy(rule.style),
    });
  };
  for (const sheet of sheetsOf(doc)) {
    try {
      walk(sheet.cssRules, each, budget);
    } catch {
      // Not readable (another origin's, or still loading): its themes are the page's own business.
    }
  }
}

/**
 * Whether a selector the root doesn't match now could be a theme of the page: one that could name the root by itself,
 * and that nothing in the body matches (a component's own class, `.card`, is on elements there). Asked of `matches()`
 * and `querySelector()` only, and at most `MAX_THEME_LOOKS` selectors a look, each once.
 */
function themeJudge(doc: Document): (selector: string) => boolean {
  const judged = new Map<string, boolean>();
  return (selector) => {
    const known = judged.get(selector);
    if (known !== undefined) return known;
    if (judged.size >= MAX_THEME_LOOKS) return false;
    const theme = couldNameBody(selector) || (couldNameRoot(selector) && !inBody(doc, selector));
    judged.set(selector, theme);
    return theme;
  };
}

function inBody(doc: Document, selector: string): boolean {
  try {
    return !!doc.body && (doc.body.matches(selector) || !!doc.body.querySelector(selector));
  } catch {
    return true;
  }
}

/**
 * What each token is declared as under the selectors that apply to the root now, under the other selectors that could
 * be the page's themes (`themeJudge`), and under `scopes` whether they apply or not, in the order the rules come.
 */
export function themeDeclarations(doc: Document, scopes: readonly string[] = []): Map<string, ThemeDeclaration[]> {
  const found = new Map<string, ThemeDeclaration[]>();
  const isTheme = themeJudge(doc);
  eachThemeRule(doc, ({ selector, applies, body, declares }) => {
    if (!declares.length || (!applies && !scopes.includes(selector) && !isTheme(selector))) return;
    for (const [name, declared] of declares) {
      const list = found.get(name) ?? [];
      const at = list.findIndex((t) => t.selector === selector);
      const entry = { selector, declared, applies, ...(body && { body }) };
      if (at >= 0) list[at] = entry;
      else if (list.length < MAX_THEMES) list.push(entry);
      found.set(name, list);
    }
  });
  for (const [name, list] of found) found.set(name, byBodyCascade(doc, list));
  return found;
}

/** The selectors of the rules that declare this token and pass `wanted`, each once, in the order they come. */
function declaring(doc: Document, name: string, wanted: (rule: ThemeRule) => boolean): string[] {
  const selectors: string[] = [];
  eachThemeRule(doc, (rule) => {
    const { selector, declares } = rule;
    if (wanted(rule) && declares.some(([n]) => n === name) && !selectors.includes(selector)) {
      if (selectors.length < MAX_THEMES) selectors.push(selector);
    }
  });
  return selectors;
}

/** Every theme's selector, applying or not, that declares this token: where the page's own rules could take its value from the root's. */
export const selectorsDeclaring = (doc: Document, name: string): string[] =>
  declaring(doc, name, ({ selector }) => !isRootSelector(selector));

/** The selectors of the body's rules that declare this token, applying or not. */
export const bodySelectorsDeclaring = (doc: Document, name: string): string[] =>
  declaring(doc, name, ({ body }) => body);
