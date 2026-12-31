// The tokens a page declares on an element inside its body (`#app { --tone }`, `.card { --pad }`), to be listed and
// never edited (src/shared/partTokens.ts), and those of them in force on one element, for its fields to choose from. One is told only when it is certain: an element of the page matches the
// rule, the cascade takes that declaration there, and what the browser computes there is what the text comes to. A
// page's selector is only ever asked of `matches()` and `querySelectorAll()`.

import { isPartSelector, MAX_PARTS, type PartReport, type PartToken } from '../shared/partTokens.ts';
import { couldNameBody } from '../shared/rootSelector.ts';
import { isRootSelector, isTokenValue } from '../shared/tokens.ts';
import { matchesBody } from './bodyTokens.ts';
import { underPrivate } from './pagePrivate.ts';
import { SheetSignature } from './sheetSignature.ts';
import { eachStyleRule, type Place, winnerOn } from './tokenCascade.ts';
import { declaredBy, matchesRoot } from './tokenThemes.ts';

/** The most selectors one read asks the page about, and the most elements of each it looks at. */
const MAX_LOOKS = 200;
const MAX_ELEMENTS = 20;

/** Tailwind's own working variables. */
const INTERNAL = /^--tw-/;
/** A state an element is in for a moment: a token set in it comes and goes under the pointer. */
const PASSING = /:(?:hover|active|focus|focus-within|focus-visible|target)(?![\w-])/i;
/** Values that show their colour as they stand, or are a number: no question to the browser. */
const PLAIN = /^(?:#|rgba?\(|[-+]?\.?\d)/i;

interface Declared extends Place {
  name: string;
  text: string;
}

/** Whether a rule is about part of the page: not the root's, a theme's or the body's, which the panel's rows tell of. */
function isOfPart(doc: Document, selector: string): boolean {
  return (
    isPartSelector(selector) &&
    !PASSING.test(selector) &&
    !isRootSelector(selector) &&
    !couldNameBody(selector) &&
    !matchesRoot(doc, selector) &&
    !matchesBody(doc, selector)
  );
}

/** Every declaration of a token by a rule of the page, whatever it reaches: each may be the one in force on an element. */
function allDeclared(doc: Document): Map<string, Declared[]> {
  const all = new Map<string, Declared[]>();
  eachStyleRule(doc, (rule, layer, order) => {
    const selector = rule.selectorText.trim();
    for (const { name, text, important } of declaredBy(rule.style)) {
      if (INTERNAL.test(name)) continue;
      const list = all.get(name) ?? [];
      list.push({ selector, layer, order, important, name, text });
      all.set(name, list);
    }
  });
  return all;
}

function matches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
}

/** The elements inside the body that selectors reach, each selector asked once and no more than `MAX_LOOKS` of them. */
class Reach {
  private readonly known = new Map<string, Element[]>();
  /** A selector went unasked, so there may be more to tell. */
  spent = false;

  constructor(private readonly doc: Document) {}

  of(selector: string): Element[] {
    const known = this.known.get(selector);
    if (known) return known;
    if (this.known.size >= MAX_LOOKS) {
      this.spent = true;
      return [];
    }
    const found = this.ask(selector);
    this.known.set(selector, found);
    return found;
  }

  private ask(selector: string): Element[] {
    try {
      return Array.from(this.doc.body?.querySelectorAll(selector) ?? []);
    } catch {
      return [];
    }
  }
}

const spaced = (text: string) => text.replace(/\s+/g, ' ').trim();

/** What the declaration comes to on the element, when the browser's own answer bears it out; else null. */
function valueOn(el: Element, { name, text }: Declared): string | null {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!style) return null;
  const filled = text.replace(/var\(\s*(--[\w-]+)\s*\)/g, (_, other) => style.getPropertyValue(other).trim());
  const computed = spaced(style.getPropertyValue(name));
  return computed && computed === spaced(filled) ? computed : null;
}

/** What it comes to on the elements where it is the one in force: empty when it is on none of those looked at. */
function valuesIn(elements: Element[], d: Declared, rivals: Declared[]): Set<string> {
  const values = new Set<string>();
  for (const el of elements.slice(0, MAX_ELEMENTS)) {
    if (winnerOn(el, rivals, (p) => matches(el, p.selector)) !== d) continue;
    const value = valueOn(el, d);
    if (value !== null) values.add(value);
    // A literal is the same wherever it is in force.
    if (value !== null && !d.text.includes('var(')) break;
  }
  return values;
}

function partOf(d: Declared, elements: Element[], rivals: Declared[]): PartToken | null {
  const values = valuesIn(elements, d, rivals);
  if (!values.size) return null;
  const [value] = values;
  // One value for all of them, and all of them looked at: otherwise the text is all there is to say.
  const sure = values.size === 1 && elements.length <= MAX_ELEMENTS && isTokenValue(value);
  const told = sure && value !== spaced(d.text);
  return { selector: d.selector, name: d.name, declared: d.text, ...(told && { value }) };
}

function withColor(doc: Document, t: PartToken, colorOf: (doc: Document, value: string) => string | null): PartToken {
  const shown = t.value ?? t.declared;
  if (PLAIN.test(shown) || shown.includes('var(')) return t;
  const color = colorOf(doc, shown);
  return color ? { ...t, color } : t;
}

/** The tokens declared on part of the page, in the order the page declares them, at most `MAX_PARTS`. */
export function readParts(doc: Document, colorOf: (doc: Document, value: string) => string | null): PartReport {
  const all = allDeclared(doc);
  const reach = new Reach(doc);
  const list: PartToken[] = [];
  const inOrder = [...all.values()].flat().sort((a, b) => a.order - b.order);
  const ofPart = new Map<string, boolean>();
  for (const d of inOrder) {
    if (!ofPart.has(d.selector)) ofPart.set(d.selector, isOfPart(doc, d.selector));
    if (!ofPart.get(d.selector)) continue;
    const elements = reach.of(d.selector);
    const part = elements.length ? partOf(d, elements, all.get(d.name) ?? []) : null;
    if (!part) continue;
    if (list.length >= MAX_PARTS) return { list, more: true };
    list.push(withColor(doc, part, colorOf));
  }
  return { list, more: reach.spent };
}

const computedOn = (el: Element, name: string): string =>
  spaced(el.ownerDocument.defaultView?.getComputedStyle(el).getPropertyValue(name) ?? '');

/** The element and what it is inside, from it out to the body, which isn't one: those the page's own rules can match. */
function elementsAround(el: Element): Element[] {
  const doc = el.ownerDocument;
  const found: Element[] = [];
  // From a shadow root on to its host, which is what its elements inherit from.
  let node: Node | null = el;
  while (node && node !== doc.body && node !== doc.documentElement) {
    if (node.nodeType === Node.ELEMENT_NODE && node.getRootNode() === doc) found.push(node as Element);
    node = node.parentNode ?? (node as ShadowRoot).host ?? null;
  }
  return found;
}

/**
 * The declaration of one token by part of the page that is in force on `el`: the nearest of `around` a rule gives the
 * token is given it by a part's rule, and `el` has the value it comes to there. Null for any other, or when unsure.
 */
function inForceOn(el: Element, around: Element[], rivals: Declared[], ofPart: (selector: string) => boolean) {
  if (!rivals.some((d) => ofPart(d.selector))) return null;
  for (const node of around) {
    const d = winnerOn(node, rivals, (p) => matches(node, p.selector));
    if (!d) continue;
    const value = ofPart(d.selector) ? valueOn(node, d) : null;
    // Not the same on the element: something between that this walk can't read declares it again.
    return isTokenValue(value) && computedOn(el, d.name) === value ? { d, value } : null;
  }
  return null;
}

/** How long a walk of the page's rules is kept, as the walk for an element's own tokens is (usedTokens.ts). */
const KEEP_MS = 1000;
interface Walked {
  sheets: SheetSignature;
  read: string;
  at: number;
  all: Map<string, Declared[]>;
}
const walked = new WeakMap<Document, Walked>();

/** `allDeclared`, once for the many times a selection is measured again while a value is dragged. */
function declaredNow(doc: Document): Map<string, Declared[]> {
  const had = walked.get(doc);
  const sheets = had?.sheets ?? new SheetSignature(doc);
  const read = sheets.read();
  const at = performance.now();
  if (had && had.read === read && at - had.at < KEEP_MS) return had.all;
  const all = allDeclared(doc);
  walked.set(doc, { sheets, read, at, all });
  return all;
}

/**
 * The tokens declared on part of the page that `el` is in, or is, each with what it comes to on `el`: what `var(--name)`
 * written on it would be, for its fields to be given. The nearest declaration of a name, as it is inherited. None for what is private: an
 * unquoted value can be a person's name.
 */
export function partsAround(el: Element, colorOf: (doc: Document, value: string) => string | null): PartToken[] {
  if (underPrivate(el)) return [];
  const doc = el.ownerDocument;
  const around = elementsAround(el);
  const known = new Map<string, boolean>();
  const ofPart = (selector: string): boolean => {
    const is = known.get(selector) ?? isOfPart(doc, selector);
    known.set(selector, is);
    return is;
  };
  const list: PartToken[] = [];
  for (const rivals of declaredNow(doc).values()) {
    if (list.length >= MAX_PARTS) break;
    const found = inForceOn(el, around, rivals, ofPart);
    if (!found) continue;
    const { selector, name, text } = found.d;
    list.push(withColor(doc, { selector, name, declared: text, value: found.value }, colorOf));
  }
  return list;
}
