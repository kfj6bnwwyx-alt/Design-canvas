// Design tokens in the page (SPEC.md, "Tokens"): the custom properties its stylesheets declare on the root or body, read with
// what the page computes them to and the text of their declarations, and shown with another value through a sheet the
// canvas owns. Nothing in the page's own styles or tree changes, so taking the sheet away leaves the page exactly as it
// was.

import type { PartReport } from '../shared/partTokens.ts';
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
import { atOnce } from './atOnce.ts';
import { matchesBody } from './bodyTokens.ts';
import { resolveColor, tripletUses } from './colorTokens.ts';
import { readParts } from './partTokens.ts';
import { PreviewSheet } from './previewSheet.ts';
import { winnerOn } from './tokenCascade.ts';
import { mediaDeclarations } from './tokenMedia.ts';
import { sheetsOf } from './tokenSheets.ts';
import { type Cascade, matchesRoot, type Rivals, readCascade, rivalsOf } from './tokenThemes.ts';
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
  /** The tokens declared on part of the page (partTokens.ts), when there are any: told apart, since they are only to be read. */
  parts?: PartReport;
}

/**
 * What the page declares, on its root or (where the body matches its rule now) on its body, each with the text of the
 * root's declaration, if it has one: a body's token is read from the body, and listed after the root's.
 */
function namesOf(doc: Document, { themes, base }: Cascade): [string, string, boolean][] {
  const declared = declaredTokens(doc);
  // The text the cascade takes, where it says (`@layer`, `!important`, weight), over the last one written.
  for (const [name, text] of base) if (declared.has(name)) declared.set(name, text);
  const onBody = (name: string) => !!themes.get(name)?.some((t) => t.body && t.applies);
  const names = [...declared.keys(), ...[...themes.keys()].filter((n) => !declared.has(n) && onBody(n))];
  return names.map((name) => [name, declared.get(name) ?? '', onBody(name)]);
}

/**
 * Every token the page declares on its root or body with its computed value, at most `MAX_TOKENS`, and how many more there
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
  const ofBody = doc.body ? view.getComputedStyle(doc.body) : computed;
  const found: LiveToken[] = [];
  const cascade = readCascade(doc, scopes);
  const { themes } = cascade;
  const widths = mediaDeclarations(doc);
  for (const [name, text, onBody] of namesOf(doc, cascade)) {
    if (!isTokenName(name) || INTERNAL.test(name)) continue;
    // Where the body declares it, the body's value is what the page's content uses.
    const value = (onBody ? ofBody : computed).getPropertyValue(name).trim();
    if (!value || value.length > MAX_TOKEN_VALUE || !isTokenValue(value)) continue;
    const themed = themes.get(name);
    found.push({
      name,
      value,
      ...(text && text !== value && isTokenValue(text) && { declared: text }),
      ...(themed?.length && { themes: themed }),
      ...widths.get(name),
    });
  }
  const tokens = found.slice(0, MAX_TOKENS);
  markColors(doc, tokens, colorOf);
  return { tokens, omitted: found.length - tokens.length, ...alsoTold(doc, colorOf) };
}

/** What a read says beside the page's tokens, each only when there is any: the sheets it can't read, and the tokens on part of the page. */
function alsoTold(doc: Document, colorOf: typeof resolveColor): Pick<TokenReport, 'unreadable' | 'parts'> {
  const unreadable = unreadableHosts(doc);
  const parts = readParts(doc, colorOf);
  return {
    ...(unreadable.length && { unreadable }),
    ...((parts.list.length || parts.more) && { parts }),
  };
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

/** A value shown for a token: for its base declaration, or for the theme whose declaration it is. */
interface Shown {
  name: string;
  value: string;
  /** The theme or body rule it is shown for: only while the root or body matches it. Null for the base declaration. */
  selector: string | null;
  /** The page's rules that declare the token, on the root and on the body: which of them is in force says whether this value shows. */
  rivals: Rivals;
}

/**
 * The tokens the board is showing with another value, through one constructed sheet (`PreviewSheet`). Custom properties
 * inherit, so the root is all it has to reach, except for a token the body declares, which shadows the root's value and
 * so is set on the body too. `!important` is what makes a value win over the page's own rule for the token.
 *
 * A value for a theme (`.dark`) is shown only while the root matches that selector, one for a body rule only while it is
 * the body's rule in force (the strongest of those declaring the token that the body matches), both asked of `matches()`
 * again when the root's or body's class or attributes change, and both win over a base value of the token. A base value
 * is not shown while a rule of the page that declares the token again matches the root, as the page's own base
 * declaration isn't. A selector is never put in the sheet at all.
 */
export class TokenPreview {
  private readonly shown = new Map<string, Shown>();
  private readonly sheet: PreviewSheet;
  private watching: MutationObserver | null = null;

  constructor(private readonly doc: Document = document) {
    this.sheet = new PreviewSheet(doc);
  }

  /**
   * Show `name` as `value` in the page, or as the page has it for `null`; for the base declaration, or the theme or body
   * rule named by `selector`. Whether it took: a name, selector or value that wouldn't be safe, or that the browser
   * doesn't accept, is refused and leaves the token as the page has it.
   */
  set(name: string, value: string | null, selector?: string): boolean {
    if (!isTokenName(name) || (value !== null && !isTokenValue(value))) return false;
    if (selector !== undefined && !isThemeSelector(selector)) return false;
    // Every element may take the value, so a transition anywhere on the page that this starts is ended.
    return atOnce(
      () => this.doc.getAnimations?.(),
      () => this.put(name, value, selector),
    );
  }

  private put(name: string, value: string | null, selector: string | undefined): boolean {
    const key = `${selector ?? ''}\n${name}`;
    let took = true;
    if (value === null) this.shown.delete(key);
    else if (this.sheet.accepts(name, value.trim())) {
      this.shown.set(key, { name, value: value.trim(), selector: selector ?? null, rivals: rivalsOf(this.doc, name) });
    } else took = false;
    this.refresh();
    return took;
  }

  /**
   * Shows what is in force for the root's and body's attributes as they are now, and puts the sheet back where the page
   * has dropped it (a page that sets its own `adoptedStyleSheets`).
   */
  refresh(): void {
    this.sheet.show(this.onRoot(), this.onBody());
    this.watch();
  }

  /** Stops following the root and takes everything it shows away. */
  dispose(): void {
    this.shown.clear();
    this.refresh();
  }

  /** What each token shows as on the root: a theme's value while it is in force there, else a base value while the base is. */
  private onRoot(): Map<string, string> {
    const force = new Map<string, string>();
    const shown = [...this.shown.values()];
    for (const t of [...shown.filter((v) => v.selector === null), ...shown.filter((v) => v.selector !== null)]) {
      if (this.isInForceOnRoot(t)) force.set(t.name, t.value);
    }
    return force;
  }

  private isInForceOnRoot({ selector, rivals }: Shown): boolean {
    const root = this.doc.documentElement;
    const winner = winnerOn(root, rivals.root, (p) => matchesRoot(this.doc, p.selector));
    if (selector === null) return !winner || winner.base;
    return matchesRoot(this.doc, selector) && (!winner || winner.selector === selector);
  }

  /** What each token shows as on the body: the value for the body's rule in force, when there is one shown. */
  private onBody(): Map<string, string> {
    const force = new Map<string, string>();
    const { body } = this.doc;
    for (const t of this.shown.values()) {
      if (t.selector === null || !body) continue;
      const winner = winnerOn(body, t.rivals.body, (p) => matchesBody(this.doc, p.selector));
      if (winner?.selector === t.selector) force.set(t.name, t.value);
    }
    return force;
  }

  /** Looks at the root's and body's attributes while a value that a theme or body rule could change is shown, and not otherwise. */
  private watch(): void {
    const needed = [...this.shown.values()].some((t) => t.selector !== null || t.rivals.root.some((p) => !p.base));
    if (!needed) {
      this.watching?.disconnect();
      this.watching = null;
      return;
    }
    const view = this.doc.defaultView;
    if (this.watching || !view?.MutationObserver) return;
    this.watching = new view.MutationObserver(() => this.refresh());
    this.watching.observe(this.doc.documentElement, { attributes: true });
    if (this.doc.body) this.watching.observe(this.doc.body, { attributes: true });
  }
}
