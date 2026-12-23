// The tokens a page declares on an element inside its body (`#app { --tone }`, `.card { --pad }`), to be listed and
// never edited (src/shared/partTokens.ts). One is told only when it is certain: an element of the page matches the
// rule, the cascade takes that declaration there, and what the browser computes there is what the text comes to. A
// page's selector is only ever asked of `matches()` and `querySelectorAll()`.

import { isPartSelector, MAX_PARTS, type PartReport, type PartToken } from '../shared/partTokens.ts';
import { couldNameBody } from '../shared/rootSelector.ts';
import { isRootSelector, isTokenValue } from '../shared/tokens.ts';
import { matchesBody } from './bodyTokens.ts';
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
