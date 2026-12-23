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
import { matchesBody } from './bodyTokens.ts';
import { byStanding, eachStyleRule, type Place, winnerOn } from './tokenCascade.ts';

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
 * the body's (it matches the body, or names it) or of the root's own (`:root`, `html`), and the tokens it declares.
 */
interface ThemeRule extends Omit<Place, 'important'> {
  applies: boolean;
  body: boolean;
  /** A `:root` or `html` rule: the base declaration, whether or not it also declares on the body. */
  base: boolean;
  /** A theme's or body's rule, which the panel tells of; a root rule that declares on the body too is both. */
  theme: boolean;
  declares: Declaration[];
}

interface Declaration {
  name: string;
  text: string;
  important: boolean;
}

/** The tokens a rule declares, each with its text: one whose name or value couldn't be a token's is left out. */
export function declaredBy(style: CSSStyleDeclaration): Declaration[] {
  const found: Declaration[] = [];
  for (let i = 0; i < style.length; i++) {
    const name = style.item(i);
    const text = style.getPropertyValue(name).trim();
    if (isTokenName(name) && isTokenValue(text)) {
      found.push({ name, text, important: style.getPropertyPriority(name) === 'important' });
    }
  }
  return found;
}

function eachThemeRule(doc: Document, visit: (rule: ThemeRule) => void): void {
  eachStyleRule(doc, (rule, layer, order) => {
    const selector = rule.selectorText.trim();
    const base = isRootSelector(selector);
    const onBody = isThemeSelector(selector) && matchesBody(doc, selector);
    // A root rule is the base declaration, and a theme's too where it declares on the body (`html, body`), overriding it.
    const theme = isThemeSelector(selector) && (!base || onBody);
    if (!base && !theme) return;
    visit({
      selector,
      layer,
      order,
      base,
      theme,
      applies: onBody || matchesRoot(doc, selector),
      body: onBody || (theme && couldNameBody(selector)),
      declares: declaredBy(rule.style),
    });
  });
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

/** A declaration as the cascade weighs it: its rule's place, with its text. */
interface Declared extends Place {
  text: string;
}

/** A theme's declaration, with its place, kept while a token's list is built. */
type Entry = ThemeDeclaration & Place;

const asPlace = (r: ThemeRule, d: Declaration): Declared => ({
  selector: r.selector,
  important: d.important,
  layer: r.layer,
  order: r.order,
  text: d.text,
});

/** One selector declaring a token twice keeps the declaration the cascade takes. */
function merge(doc: Document, list: Entry[], entry: Entry): void {
  const at = list.findIndex((t) => t.selector === entry.selector);
  if (at < 0) {
    if (list.length < MAX_THEMES) list.push(entry);
    return;
  }
  const el = entry.body ? (doc.body ?? doc.documentElement) : doc.documentElement;
  list[at] = byStanding(el, [list[at], entry])[1];
}

/** The root's declarations in force and the body's, strongest last: a root theme beaten by the base rule doesn't apply. */
function weighed(doc: Document, list: Entry[], base: Declared | null): ThemeDeclaration[] {
  const onRoot = (t: Entry) => t.applies && !t.body;
  const beaten = new Set(
    base ? list.filter((t) => onRoot(t) && byStanding(doc.documentElement, [t, base]).at(-1) === base) : [],
  );
  const live = list.map((t) => (beaten.has(t) ? { ...t, applies: false } : t));
  const sorted = (el: Element, wanted: (t: Entry) => boolean) => {
    const pool = byStanding(el, live.filter(wanted));
    let next = 0;
    return (t: Entry) => (wanted(t) ? pool[next++] : t);
  };
  const roots = live.filter((t) => !t.body).map(sorted(doc.documentElement, onRoot));
  const bodies = byStanding(
    doc.body ?? doc.documentElement,
    live.filter((t) => t.body),
  );
  return [...roots, ...bodies].map(({ selector, declared, applies, body }) => ({
    selector,
    declared,
    applies,
    ...(body && { body }),
  }));
}

/** What a page declares for its tokens: the themes' and body's declarations, and the text of the root's in force. */
export interface Cascade {
  themes: Map<string, ThemeDeclaration[]>;
  base: Map<string, string>;
}

/**
 * What each token is declared as under the selectors that apply to the root or body now, under the other selectors that
 * could be the page's themes (`themeJudge`), and under `scopes` whether they apply or not, in the order the page puts
 * them in force (the one in force last), with the text of the root declaration the cascade takes.
 */
export function readCascade(doc: Document, scopes: readonly string[] = []): Cascade {
  const found = new Map<string, Entry[]>();
  const bases = new Map<string, Declared[]>();
  const isTheme = themeJudge(doc);
  eachThemeRule(doc, (rule) => {
    const { selector, applies, body, declares } = rule;
    if (rule.base) {
      for (const d of declares) bases.set(d.name, [...(bases.get(d.name) ?? []), asPlace(rule, d)]);
    }
    if (!rule.theme || !declares.length || (!applies && !scopes.includes(selector) && !isTheme(selector))) return;
    for (const d of declares) {
      const list = found.get(d.name) ?? [];
      const { text, ...place } = asPlace(rule, d);
      merge(doc, list, { ...place, declared: text, applies, ...(body && { body }) });
      found.set(d.name, list);
    }
  });
  const root = doc.documentElement;
  const base = new Map<string, string>();
  const themes = new Map<string, ThemeDeclaration[]>();
  const winners = new Map(
    [...bases].map(([name, all]) => [name, winnerOn(root, all, (p) => matchesRoot(doc, p.selector))]),
  );
  for (const [name, winner] of winners) if (winner) base.set(name, winner.text);
  for (const [name, list] of found) themes.set(name, weighed(doc, list, winners.get(name) ?? null));
  return { themes, base };
}

export const themeDeclarations = (doc: Document, scopes: readonly string[] = []) => readCascade(doc, scopes).themes;

/**
 * The places that declare a token on the root (`base` for a `:root` or `html` rule, else a theme's), and on the body:
 * what a preview is weighed against.
 */
export interface Rivals {
  root: (Place & { base: boolean })[];
  body: Place[];
}

export function rivalsOf(doc: Document, name: string): Rivals {
  const rivals: Rivals = { root: [], body: [] };
  eachThemeRule(doc, (rule) => {
    const declared = rule.declares.filter((d) => d.name === name);
    for (const d of declared) {
      const place = asPlace(rule, d);
      if (rule.base || rule.theme) rivals.root.push({ ...place, base: rule.base });
      if (rule.theme && rule.body) rivals.body.push(place);
    }
  });
  return rivals;
}
