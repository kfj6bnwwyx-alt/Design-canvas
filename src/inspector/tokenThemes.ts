// A token a theme sets again (SPEC.md, "Tokens"): `.dark { --brand: … }` beside `:root { --brand: … }`. Which rules the
// root matches now, and what they declare, so the panel can show the theme's value and edit the theme's declaration.
// The page's selector is only ever asked of `matches()`; nothing is built from it.

import {
  isRootSelector,
  isThemeSelector,
  isTokenName,
  isTokenValue,
  MAX_THEMES,
  type ThemeDeclaration,
} from '../shared/tokens.ts';
import { couldNameRoot } from './rootSelector.ts';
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

/** What a look at one style rule found: its theme selector, whether the root matches it now, and the tokens it declares. */
interface ThemeRule {
  selector: string;
  applies: boolean;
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

/** Calls `each` for every style rule that is no root rule: in a layer or `@supports`, never in a media query or nested. */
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
    if (isRootSelector(selector) || !isThemeSelector(selector)) return;
    visit({ selector, applies: matchesRoot(doc, selector), declares: declaredBy(rule.style) });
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
    const theme = couldNameRoot(selector) && !inBody(doc, selector);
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
  eachThemeRule(doc, ({ selector, applies, declares }) => {
    if (!declares.length || (!applies && !scopes.includes(selector) && !isTheme(selector))) return;
    for (const [name, declared] of declares) {
      const list = found.get(name) ?? [];
      const at = list.findIndex((t) => t.selector === selector);
      if (at >= 0) list[at] = { selector, declared, applies };
      else if (list.length < MAX_THEMES) list.push({ selector, declared, applies });
      found.set(name, list);
    }
  });
  return found;
}

/** Every selector, applying or not, whose rule declares this token: where the page's own rules could take its value from the root's. */
export function selectorsDeclaring(doc: Document, name: string): string[] {
  const selectors: string[] = [];
  eachThemeRule(doc, ({ selector, declares }) => {
    if (declares.some(([n]) => n === name) && !selectors.includes(selector) && selectors.length < MAX_THEMES) {
      selectors.push(selector);
    }
  });
  return selectors;
}
