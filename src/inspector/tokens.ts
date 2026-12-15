// Design tokens in the page (SPEC.md, "Tokens"): the custom properties its stylesheets declare on the root, read with
// what the page computes them to and the text of their declarations, and shown with another value through a sheet the
// canvas owns. Nothing in the page's own styles or tree changes, so taking the sheet away leaves the page exactly as it
// was.

import {
  isRootSelector,
  isTokenName,
  isTokenValue,
  type LiveToken,
  MAX_TOKEN_VALUE,
  MAX_TOKENS,
} from '../shared/tokens.ts';
import { isTriplet } from '../shared/tripletColors.ts';
import { resolveColor, tripletUses } from './colorTokens.ts';
import { isOwnSheet, markOwnSheet } from './embedShield.ts';

/** Tailwind's own working variables, not something to design with. */
const INTERNAL = /^--tw-/;

/** The most rules one read looks at: a huge sheet is read as far as this, never without end. */
const MAX_RULES = 20_000;
/** The most names one read collects, before the ones it leaves out (`--tw-*`, empty or too long) are taken off. */
const MAX_NAMES = MAX_TOKENS * 2;

/** What a read has left to look at. */
interface Budget {
  rules: number;
}

/** Values that are a colour as they stand, and no question to the browser. */
const PLAIN_COLOR = /^(?:#|rgba?\()/i;

/** What the root's rules declare: each custom property with the text of its last declaration, in the order first declared. */
export type Declared = Map<string, string>;

function declare(style: CSSStyleDeclaration, into: Declared): void {
  for (let i = 0; i < style.length && into.size < MAX_NAMES; i++) {
    const name = style.item(i);
    if (name.startsWith('--')) into.set(name, style.getPropertyValue(name).trim());
  }
}

/**
 * The custom properties declared on the root in these rules, each with its last declared text. A rule inside a layer or
 * `@supports` counts; one inside a media query doesn't, since it holds for some windows only, and neither does a nested
 * rule, which is about something under the root, or a theme's own (`.dark`, `[data-theme=dark]`). Stops once the
 * budget is spent or enough names are found.
 */
export function rootDeclarations(
  rules: CSSRuleList,
  into: Declared = new Map(),
  budget: Budget = { rules: MAX_RULES },
): Declared {
  for (const rule of Array.from(rules)) {
    if (budget.rules-- <= 0 || into.size >= MAX_NAMES) break;
    if ('selectorText' in rule) {
      if (isRootSelector(String((rule as CSSStyleRule).selectorText))) declare((rule as CSSStyleRule).style, into);
    } else if ('cssRules' in rule && !('media' in rule)) {
      rootDeclarations((rule as CSSGroupingRule).cssRules, into, budget);
    }
  }
  return into;
}

function sheetsOf(doc: Document): CSSStyleSheet[] {
  return [...Array.from(doc.styleSheets), ...doc.adoptedStyleSheets].filter((s) => !isOwnSheet(s));
}

/** What the page's readable stylesheets declare on the root; another origin's sheet without CORS can't be read, and is passed over. */
export function declaredTokens(doc: Document): Declared {
  const declared: Declared = new Map();
  const budget = { rules: MAX_RULES };
  for (const sheet of sheetsOf(doc)) {
    try {
      rootDeclarations(sheet.cssRules, declared, budget);
    } catch {
      // Not readable (another origin's, or still loading): its tokens are the page's own business.
    }
  }
  return declared;
}

/** The names the page declares on its root. */
export const declaredTokenNames = (doc: Document): Set<string> => new Set(declaredTokens(doc).keys());

/** What a read of the page's tokens found: the first `MAX_TOKENS`, and how many more it left out. */
export interface TokenReport {
  tokens: LiveToken[];
  /**
   * The tokens past `MAX_TOKENS` that could have been listed. A lower bound: a page that declares more names than
   * `MAX_NAMES`, or has more rules than a read looks at, has more that were never counted.
   */
  omitted: number;
}

/**
 * Every token the page declares on its root with its computed value, at most `MAX_TOKENS`, and how many more there
 * were. One with no value, or a value that couldn't be a token's (too long, or holding `url()`), is left out, since an
 * edit of it couldn't be sent. A declaration's text is carried when it too could be.
 */
export function readTokenReport(doc: Document = document, colorOf = resolveColor): TokenReport {
  const view = doc.defaultView;
  if (!view) return { tokens: [], omitted: 0 };
  const computed = view.getComputedStyle(doc.documentElement);
  const found: LiveToken[] = [];
  for (const [name, text] of declaredTokens(doc)) {
    if (!isTokenName(name) || INTERNAL.test(name)) continue;
    const value = computed.getPropertyValue(name).trim();
    if (!value || value.length > MAX_TOKEN_VALUE || !isTokenValue(value)) continue;
    found.push({ name, value, ...(text && text !== value && isTokenValue(text) && { declared: text }) });
  }
  const tokens = found.slice(0, MAX_TOKENS);
  markColors(doc, tokens, colorOf);
  return { tokens, omitted: found.length - tokens.length };
}

/** Says which tokens are colours the panel couldn't tell from their value: a name the browser knows, and a triplet the page wraps. */
function markColors(
  doc: Document,
  tokens: LiveToken[],
  colorOf: (doc: Document, value: string) => string | null,
): void {
  const triplets = new Set(tokens.filter((t) => isTriplet(t.value)).map((t) => t.name));
  const uses = triplets.size ? tripletUses(sheetsOf(doc), triplets) : new Map();
  for (const token of tokens) {
    const fn = uses.get(token.name);
    if (fn) token.triplet = fn;
    else if (!triplets.has(token.name) && !PLAIN_COLOR.test(token.value)) {
      const color = colorOf(doc, token.value);
      if (color) token.color = color;
    }
  }
}

/** The tokens of `readTokenReport`, without the count of those left out. */
export const readTokens = (doc: Document = document): LiveToken[] => readTokenReport(doc).tokens;

/** The one rule of the canvas's sheet: the root, each token written into it as `!important` so no theme's own rule wins. */
const PREVIEW_RULE = ':root {}';

/**
 * The tokens the board is showing with another value: one constructed sheet adopted by the document, registered as the
 * canvas's own so a snapshot leaves it out. Custom properties inherit, so the root is all it has to reach. `!important`
 * is what makes it one value for a token whatever the theme: a `.dark` rule that sets the token is outranked.
 *
 * A value is never joined into rule text: the sheet holds one fixed rule and each token is set on it as a property, so
 * a value that doesn't parse can only fail itself and never takes a later token with it.
 */
export class TokenPreview {
  private readonly values = new Map<string, string>();
  private sheet: CSSStyleSheet | null = null;
  private style: CSSStyleDeclaration | null = null;

  constructor(private readonly doc: Document = document) {}

  /**
   * Show `name` as `value` in the page, or as the page has it for `null`. Whether it took: a name or value that
   * wouldn't be safe, or that the browser doesn't accept, is refused and leaves the token as the page has it.
   */
  set(name: string, value: string | null): boolean {
    if (!isTokenName(name) || (value !== null && !isTokenValue(value))) return false;
    const took = value === null ? this.clear(name) : this.put(name, value.trim());
    this.refresh();
    return took;
  }

  /** Puts the sheet back where the page has dropped it (a page that sets its own `adoptedStyleSheets`). */
  refresh(): void {
    const adopted = this.doc.adoptedStyleSheets ?? [];
    const sheet = this.values.size ? this.sheet : null;
    if (sheet && !adopted.includes(sheet)) this.doc.adoptedStyleSheets = [...adopted, sheet];
    if (!sheet && this.sheet && adopted.includes(this.sheet)) {
      this.doc.adoptedStyleSheets = adopted.filter((s) => s !== this.sheet);
    }
  }

  private clear(name: string): boolean {
    this.values.delete(name);
    this.style?.removeProperty(name);
    return true;
  }

  private put(name: string, value: string): boolean {
    const style = this.styleOf();
    if (!style) return false;
    style.removeProperty(name);
    style.setProperty(name, value, 'important');
    if (!style.getPropertyValue(name)) {
      this.values.delete(name);
      return false;
    }
    this.values.set(name, value);
    return true;
  }

  private styleOf(): CSSStyleDeclaration | null {
    if (this.style) return this.style;
    try {
      const sheet = new (this.doc.defaultView ?? window).CSSStyleSheet();
      sheet.replaceSync(PREVIEW_RULE);
      markOwnSheet(sheet);
      this.sheet = sheet;
      this.style = (sheet.cssRules[0] as CSSStyleRule).style;
    } catch {
      // A browser without constructed sheets shows no token preview.
      this.sheet = null;
      this.style = null;
    }
    return this.style;
  }
}
