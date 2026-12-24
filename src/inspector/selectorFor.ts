// The selector an element is named by, precise enough for the LLM to grep for and for the canvas to find the element
// again: ids win, otherwise tag + classes with :nth-of-type where siblings are ambiguous, up to four levels in each
// tree. Shadow-root boundaries are joined with ` >>> `, and every host is written however deep the element is, since
// nothing outside a root can find what is inside it without it.

import { MAX_SELECTOR } from '../shared/elementMap.ts';
import { stableClassNames } from '../shared/stateClasses.ts';

/** The most levels written in one tree (the document's, or a shadow root's). */
const LEVELS = 4;
const PLAIN_ID = /^[A-Za-z][\w-]*$/;

export function selectorFor(el: Element): string {
  const scopes: string[][] = [];
  for (let node: Element | null = el; node; node = hostOf(node)) scopes.unshift(scopeOf(node));
  return within(scopes);
}

/** The host of the shadow root an element is in; null for one in the document. */
function hostOf(el: Element): Element | null {
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** The levels of one tree that lead to `el`, outermost first. */
function scopeOf(el: Element): string[] {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== document.documentElement && parts.length < LEVELS) {
    if (node.id && PLAIN_ID.test(node.id)) {
      parts.unshift(`#${node.id}`);
      break;
    }
    parts.unshift(segment(node));
    node = node.parentElement;
  }
  return parts;
}

const write = (scopes: string[][]): string => scopes.map((parts) => parts.join(' > ')).join(' >>> ');

/**
 * The selector kept to what can be saved and published: the ancestors of each tree's last part are dropped first, the
 * document's before a root's, and then classes. The hosts and the element itself always stay.
 */
function within(scopes: string[][]): string {
  for (const parts of scopes) while (parts.length > 1 && write(scopes).length > MAX_SELECTOR) parts.shift();
  for (const parts of scopes) if (write(scopes).length > MAX_SELECTOR) parts[0] = parts[0].replace(/\.[\w-]+/g, '');
  return write(scopes);
}

function segment(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const cls = stableClassNames(el.getAttribute('class') ?? '')
    .filter((c) => /^[A-Za-z_-][\w-]*$/.test(c))
    .slice(0, 3);
  let seg = tag + cls.map((c) => `.${c}`).join('');
  // A root's own children have no parent element, but the root still holds their siblings.
  const siblings = (el.parentNode as ParentNode | null)?.children;
  if (siblings) {
    const same = Array.from(siblings).filter((s) => s.tagName === el.tagName);
    if (same.length > 1) seg += `:nth-of-type(${same.indexOf(el) + 1})`;
  }
  return seg;
}
