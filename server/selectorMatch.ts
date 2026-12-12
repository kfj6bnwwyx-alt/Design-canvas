// Finding an element of a saved page by the kind of selector the canvas gives elements (`selectorFor` in
// src/inspector/snapshot.ts): `#id`, or tag and classes with `:nth-of-type(n)`, one inside the next (`>` or a space).
// parse5 has no selector engine, and a page's markup is untrusted, so this reads only that much and refuses the rest.

import type { DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
export type Element = DefaultTreeAdapterMap['element'];

/** One element's part of a selector. */
interface Compound {
  tag?: string;
  id?: string;
  classes: string[];
  nth?: number;
  /** Whether it must be the parent's own child (`>`), not just inside it. */
  child: boolean;
}

const MAX_SELECTOR = 1000;
const NAME = '[A-Za-z_][\\w-]*';
const COMPOUND = new RegExp(`^(${NAME})?(?:#(${NAME}))?((?:\\.${NAME})*)(?::nth-of-type\\((\\d{1,4})\\))?$`);

const isElement = (node: Node): node is Element => 'tagName' in node;

/** The parts of a selector, outermost first; or why it can't be read. */
export function parseSelector(selector: string): { parts: Compound[] } | { error: string } {
  const text = selector.trim();
  if (!text || text.length > MAX_SELECTOR) return { error: 'The selector is empty or too long.' };
  if (text.includes('>>>')) return { error: "A selector can't go through a shadow root here." };
  const parts: Compound[] = [];
  let child = false;
  for (const token of text.replace(/\s*>\s*/g, ' > ').split(/\s+/)) {
    if (token === '>') {
      child = true;
      continue;
    }
    const part = parseCompound(token, child && parts.length > 0);
    if (!part) {
      return {
        error: `Can't read "${token}". Use the selector the canvas gives: tag, #id and .class, :nth-of-type(n).`,
      };
    }
    parts.push(part);
    child = false;
  }
  return parts.length ? { parts } : { error: 'The selector is empty.' };
}

/** One element's part, or null when it isn't in the little a selector may say. */
function parseCompound(token: string, child: boolean): Compound | null {
  const m = COMPOUND.exec(token);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return {
    ...(m[1] && { tag: m[1].toLowerCase() }),
    ...(m[2] && { id: m[2] }),
    classes: m[3] ? m[3].slice(1).split('.') : [],
    ...(m[4] && { nth: Number(m[4]) }),
    child,
  };
}

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;

function matchesOne(el: Element, c: Compound, parent: Node | null): boolean {
  if (c.tag && el.tagName.toLowerCase() !== c.tag) return false;
  if (c.id && attr(el, 'id') !== c.id) return false;
  if (c.classes.length) {
    const have = new Set((attr(el, 'class') ?? '').split(/\s+/));
    if (!c.classes.every((cls) => have.has(cls))) return false;
  }
  if (c.nth === undefined) return true;
  const siblings = parent && 'childNodes' in parent ? parent.childNodes.filter(isElement) : [];
  return siblings.filter((s) => s.tagName === el.tagName).indexOf(el) + 1 === c.nth;
}

/** An element on the way down to the one being looked at, with what it's in. */
interface Step {
  el: Element;
  parent: Node;
}

/** Whether `path` (the element's ancestors, nearest last, then itself) ends in what `parts` describe. */
function fits(path: Step[], parts: Compound[]): boolean {
  const go = (pi: number, ei: number): boolean => {
    const part = parts[pi];
    if (!part) return true;
    if (!matchesOne(path[ei].el, part, path[ei].parent)) return false;
    if (pi === 0) return true;
    if (part.child) return ei > 0 && go(pi - 1, ei - 1);
    for (let up = ei - 1; up >= 0; up--) if (go(pi - 1, up)) return true;
    return false;
  };
  return go(parts.length - 1, path.length - 1);
}

/** Every element of a page the selector names, in document order. */
export function findAll(root: Node, parts: Compound[]): Element[] {
  const found: Element[] = [];
  const visit = (node: Node, parent: Node | null, path: Step[]) => {
    const here = parent && isElement(node) ? [...path, { el: node, parent }] : path;
    if (parent && isElement(node) && fits(here, parts)) found.push(node);
    if ('childNodes' in node) for (const child of node.childNodes) visit(child, node, here);
  };
  visit(root, null, []);
  return found;
}
