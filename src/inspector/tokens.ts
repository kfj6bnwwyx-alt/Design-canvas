// Design tokens in the page (SPEC.md, "Tokens"): the custom properties its stylesheets declare on the root, read with
// what the page computes them to, and shown with another value through a sheet the canvas owns. Nothing in the page's
// own styles or tree changes, so taking the sheet away leaves the page exactly as it was.

import { isTokenName, isTokenValue, type LiveToken, MAX_TOKEN_VALUE, MAX_TOKENS } from '../shared/tokens.ts';
import { isOwnSheet, markOwnSheet } from './embedShield.ts';

/** Whether a rule's selector names the root: `:root`, `html`, or either in a list (`:root, :host`, Tailwind 4's `@theme`). */
export function isRootSelector(selector: string): boolean {
  return selector.split(',').some((part) => {
    const s = part.trim().toLowerCase();
    return s === ':root' || s === 'html';
  });
}

/** Tailwind's own working variables, not something to design with. */
const INTERNAL = /^--tw-/;

function declaredIn(style: CSSStyleDeclaration, into: Set<string>): void {
  for (let i = 0; i < style.length; i++) {
    const name = style.item(i);
    if (name.startsWith('--')) into.add(name);
  }
}

/**
 * The custom properties declared on the root in these rules, in the order the page declares them. A rule inside a
 * layer or `@supports` counts; one inside a media query doesn't, since it holds for some windows only, and neither
 * does a nested rule, which is about something under the root.
 */
export function rootTokenNames(rules: CSSRuleList, into: Set<string> = new Set()): Set<string> {
  for (const rule of Array.from(rules)) {
    if ('selectorText' in rule) {
      if (isRootSelector(String((rule as CSSStyleRule).selectorText))) declaredIn((rule as CSSStyleRule).style, into);
    } else if ('cssRules' in rule && !('media' in rule)) {
      rootTokenNames((rule as CSSGroupingRule).cssRules, into);
    }
  }
  return into;
}

function sheetsOf(doc: Document): CSSStyleSheet[] {
  return [...Array.from(doc.styleSheets), ...doc.adoptedStyleSheets].filter((s) => !isOwnSheet(s));
}

/** The names the page's readable stylesheets declare on the root; another origin's sheet without CORS can't be read, and is passed over. */
export function declaredTokenNames(doc: Document): Set<string> {
  const names = new Set<string>();
  for (const sheet of sheetsOf(doc)) {
    try {
      rootTokenNames(sheet.cssRules, names);
    } catch {
      // Not readable (another origin's, or still loading): its tokens are the page's own business.
    }
  }
  return names;
}

/** Every token the page declares on its root with its computed value, at most `MAX_TOKENS`; the ones with no value or too long a one are left out. */
export function readTokens(doc: Document = document): LiveToken[] {
  const view = doc.defaultView;
  if (!view) return [];
  const computed = view.getComputedStyle(doc.documentElement);
  const tokens: LiveToken[] = [];
  for (const name of declaredTokenNames(doc)) {
    if (tokens.length >= MAX_TOKENS) break;
    if (!isTokenName(name) || INTERNAL.test(name)) continue;
    const value = computed.getPropertyValue(name).trim();
    if (value && value.length <= MAX_TOKEN_VALUE) tokens.push({ name, value });
  }
  return tokens;
}

/** The text of the canvas's sheet: one rule on the root, each token `!important` so no theme's own rule wins. */
export function previewCss(values: ReadonlyMap<string, string>): string {
  const lines = [...values].map(([name, value]) => `  ${name}: ${value} !important;`);
  return lines.length ? `:root {\n${lines.join('\n')}\n}` : '';
}

/**
 * The tokens the board is showing with another value: one constructed sheet adopted by the document, registered as the
 * canvas's own so a snapshot leaves it out. Custom properties inherit, so the root is all it has to reach. `!important`
 * is what makes it one value for a token whatever the theme: a `.dark` rule that sets the token is outranked.
 */
export class TokenPreview {
  private readonly values = new Map<string, string>();
  private sheet: CSSStyleSheet | null = null;

  constructor(private readonly doc: Document = document) {}

  /** Show `name` as `value` in the page, or as the page has it for `null`. A name or value that wouldn't be safe in a rule is refused. */
  set(name: string, value: string | null): boolean {
    if (!isTokenName(name) || (value !== null && !isTokenValue(value))) return false;
    if (value === null) this.values.delete(name);
    else this.values.set(name, value.trim());
    this.show();
    return true;
  }

  private show(): void {
    const css = previewCss(this.values);
    const sheet = css ? this.made() : this.sheet;
    if (!sheet) return;
    const adopted = this.doc.adoptedStyleSheets ?? [];
    if (css) sheet.replaceSync(css);
    if (css && !adopted.includes(sheet)) this.doc.adoptedStyleSheets = [...adopted, sheet];
    if (!css && adopted.includes(sheet)) this.doc.adoptedStyleSheets = adopted.filter((s) => s !== sheet);
  }

  private made(): CSSStyleSheet | null {
    if (this.sheet) return this.sheet;
    try {
      this.sheet = new (this.doc.defaultView ?? window).CSSStyleSheet();
      markOwnSheet(this.sheet);
    } catch {
      // A browser without constructed sheets shows no token preview.
      this.sheet = null;
    }
    return this.sheet;
  }
}
