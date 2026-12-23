// Design tokens in the page (SPEC.md, "Tokens"): the custom properties its stylesheets declare on the root, read with
// what the page computes them to and the text of their declarations, and shown with another value through a sheet the
// canvas owns. Nothing in the page's own styles or tree changes, so taking the sheet away leaves the page exactly as it
// was.

import {
  isRootSelector,
  isThemeSelector,
  isTokenName,
  isTokenValue,
  type LiveToken,
  MAX_TOKEN_VALUE,
  MAX_TOKENS,
} from '../shared/tokens.ts';
import { isTriplet } from '../shared/tripletColors.ts';
import { resolveColor, tripletUses } from './colorTokens.ts';
import { markOwnSheet } from './embedShield.ts';
import { mediaDeclarations } from './tokenMedia.ts';
import { sheetsOf } from './tokenSheets.ts';
import { matchesRoot, selectorsDeclaring, themeDeclarations } from './tokenThemes.ts';
import { unreadableHosts } from './unreadableSheets.ts';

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
  /** The hosts of other origins' stylesheets that can't be read (unreadableSheets.ts), so their tokens aren't here. */
  unreadable?: string[];
}

/**
 * Every token the page declares on its root with its computed value, at most `MAX_TOKENS`, and how many more there
 * were. One with no value, or a value that couldn't be a token's (too long, or holding `url()`), is left out, since an
 * edit of it couldn't be sent. A declaration's text is carried when it too could be, and so are the declarations of a
 * theme that is in force (`.dark` on the root) or that is asked for in `scopes` (the themes the board has edits in).
 */
export function readTokenReport(
  doc: Document = document,
  colorOf = resolveColor,
  scopes: readonly string[] = [],
): TokenReport {
  const view = doc.defaultView;
  if (!view) return { tokens: [], omitted: 0 };
  const computed = view.getComputedStyle(doc.documentElement);
  const found: LiveToken[] = [];
  const themes = themeDeclarations(doc, scopes);
  const widths = mediaDeclarations(doc);
  for (const [name, text] of declaredTokens(doc)) {
    if (!isTokenName(name) || INTERNAL.test(name)) continue;
    const value = computed.getPropertyValue(name).trim();
    if (!value || value.length > MAX_TOKEN_VALUE || !isTokenValue(value)) continue;
    const themed = themes.get(name);
    found.push({
      name,
      value,
      ...(text && text !== value && isTokenValue(text) && { declared: text }),
      ...(themed?.length && { themes: themed }),
      ...(widths.has(name) && { media: widths.get(name) }),
    });
  }
  const tokens = found.slice(0, MAX_TOKENS);
  markColors(doc, tokens, colorOf);
  const unreadable = unreadableHosts(doc);
  return { tokens, omitted: found.length - tokens.length, ...(unreadable.length && { unreadable }) };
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

/** A value shown for a token: for its base declaration, or for the theme whose declaration it is. */
interface Shown {
  name: string;
  value: string;
  /** The theme it is shown for: only while the root matches it. Null for the base declaration. */
  selector: string | null;
  /** For a base value: the selectors of the page's rules that declare the token again, under which the root's value is not the one in force. */
  covers: string[];
}

/**
 * The tokens the board is showing with another value: one constructed sheet adopted by the document, registered as the
 * canvas's own so a snapshot leaves it out. Custom properties inherit, so the root is all it has to reach. `!important`
 * is what makes a value win over the page's own rule for the token.
 *
 * A value for a theme (`.dark`) is shown only while the root matches that selector, asked of `matches()` again when the
 * root's class or attributes change, and wins over a base value of the token. A base value is not shown while a rule of
 * the page that declares the token again matches the root, as the page's own base declaration isn't. Either way the
 * sheet holds one fixed rule.
 *
 * A value is never joined into rule text, and a selector is never put in it at all: the sheet holds one fixed rule and
 * each token is set on it as a property, so a value that doesn't parse can only fail itself and never takes a later
 * token with it.
 */
export class TokenPreview {
  private readonly shown = new Map<string, Shown>();
  private forced = new Map<string, string>();
  private sheet: CSSStyleSheet | null = null;
  private style: CSSStyleDeclaration | null = null;
  private watching: MutationObserver | null = null;

  constructor(private readonly doc: Document = document) {}

  /**
   * Show `name` as `value` in the page, or as the page has it for `null`; for the base declaration, or the theme named
   * by `selector`. Whether it took: a name, selector or value that wouldn't be safe, or that the browser doesn't
   * accept, is refused and leaves the token as the page has it.
   */
  set(name: string, value: string | null, selector?: string): boolean {
    if (!isTokenName(name) || (value !== null && !isTokenValue(value))) return false;
    if (selector !== undefined && !isThemeSelector(selector)) return false;
    const key = `${selector ?? ''}\n${name}`;
    let took = true;
    if (value === null) this.shown.delete(key);
    else if (this.accepts(name, value.trim())) {
      const covers = selector === undefined ? selectorsDeclaring(this.doc, name) : [];
      this.shown.set(key, { name, value: value.trim(), selector: selector ?? null, covers });
    } else took = false;
    this.refresh();
    return took;
  }

  /**
   * Shows what is in force for the root's attributes as they are now, and puts the sheet back where the page has
   * dropped it (a page that sets its own `adoptedStyleSheets`).
   */
  refresh(): void {
    this.apply();
    const adopted = this.doc.adoptedStyleSheets ?? [];
    const sheet = this.forced.size ? this.sheet : null;
    if (sheet && !adopted.includes(sheet)) this.doc.adoptedStyleSheets = [...adopted, sheet];
    if (!sheet && this.sheet && adopted.includes(this.sheet)) {
      this.doc.adoptedStyleSheets = adopted.filter((s) => s !== this.sheet);
    }
  }

  /** Stops following the root and takes everything it shows away. */
  dispose(): void {
    this.shown.clear();
    this.refresh();
  }

  /** Whether the browser keeps `value` as the token's value, tried on the sheet's rule and taken off again. */
  private accepts(name: string, value: string): boolean {
    const style = this.styleOf();
    if (!style) return false;
    style.removeProperty(name);
    style.setProperty(name, value, 'important');
    const kept = !!style.getPropertyValue(name);
    style.removeProperty(name);
    // What was written for the token is gone with it, so the next apply writes it again.
    this.forced.delete(name);
    return kept;
  }

  /** What each token shows as now: a theme's value in force, else a base value no rule of the page's covers. */
  private inForce(): Map<string, string> {
    const force = new Map<string, string>();
    for (const t of this.shown.values()) {
      if (t.selector === null && !t.covers.some((c) => matchesRoot(this.doc, c))) force.set(t.name, t.value);
    }
    for (const t of this.shown.values()) {
      if (t.selector !== null && matchesRoot(this.doc, t.selector)) force.set(t.name, t.value);
    }
    return force;
  }

  /** Writes what is in force into the sheet's rule, and takes out what no longer is; what hasn't changed is left alone. */
  private apply(): void {
    const force = this.inForce();
    const style = this.styleOf();
    if (style) {
      for (const name of this.forced.keys()) if (!force.has(name)) style.removeProperty(name);
      for (const [name, value] of force) {
        if (this.forced.get(name) !== value) {
          style.removeProperty(name);
          style.setProperty(name, value, 'important');
        }
      }
    }
    this.forced = force;
    this.watch();
  }

  /** Looks at the root's attributes while a theme's value or a base value a theme could cover is shown, and not otherwise. */
  private watch(): void {
    const needed = [...this.shown.values()].some((t) => t.selector !== null || t.covers.length > 0);
    if (!needed) {
      this.watching?.disconnect();
      this.watching = null;
      return;
    }
    const view = this.doc.defaultView;
    if (this.watching || !view?.MutationObserver) return;
    this.watching = new view.MutationObserver(() => this.refresh());
    this.watching.observe(this.doc.documentElement, { attributes: true });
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
