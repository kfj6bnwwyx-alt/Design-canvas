// The page's elements as rows for the Layers tab (src/shared/elementTree.ts). Only open rows are walked, so a large page
// costs what is shown of it. The page is read and never written.

import {
  MAX_TREE_CHILDREN,
  MAX_TREE_LOOKED,
  MAX_TREE_MATCHES,
  MAX_TREE_NAME,
  MAX_TREE_OPEN,
  MAX_TREE_QUERY,
  MAX_TREE_ROWS,
  type TreeAnswer,
  type TreeAsk,
  type TreeKind,
  type TreeRow,
} from '../shared/elementTree.ts';
import { visibleShadow } from '../shared/shadow.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { clip } from '../shared/text.ts';
import type { ElementRegistry } from './registry.ts';
import { counts } from './similarMarks.ts';
import { parentOf } from './snapshot.ts';
import { real } from './unshadowed.ts';

type Registry = Pick<ElementRegistry, 'idOf' | 'own'>;

/** What is inside a drawing or a frame is nothing to pick here. */
const LEAVES = new Set(['svg', 'iframe', 'frame']);
const KINDS: Record<string, TreeKind> = {
  iframe: 'frame',
  frame: 'frame',
  img: 'image',
  picture: 'image',
  video: 'image',
  svg: 'drawing',
  canvas: 'drawing',
  a: 'control',
  button: 'control',
  input: 'control',
  select: 'control',
  textarea: 'control',
  summary: 'control',
};
const SIDES = ['top', 'right', 'bottom', 'left'];

const nameOf = (el: Element): string => real(el, 'localName');
const attribute = (el: Element, name: string): string | null => real(el, 'getAttribute')(name);

/** The children that get rows: a component's own tree first, then what the page put in it. */
function listed(el: Element): Element[] {
  if (LEAVES.has(nameOf(el))) return [];
  return [...(real(el, 'shadowRoot')?.children ?? []), ...real(el, 'children')].filter(counts);
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

function ownText(el: Element): string {
  let text = '';
  for (const node of real(el, 'childNodes')) if (real(node, 'nodeType') === Node.TEXT_NODE) text += node.textContent;
  return collapse(text);
}

const labelOf = (el: Element): string => collapse(attribute(el, 'aria-label') || attribute(el, 'alt') || '');

/** `div.card`: the tag and the first class the project wrote. */
function tagOf(el: Element): string {
  const first = stableClassNames(attribute(el, 'class') ?? '')[0];
  return nameOf(el) + (first ? `.${first}` : '');
}

interface Naming {
  name: string;
  tag: string;
  text: string;
}

function namingOf(el: Element): Naming {
  const text = ownText(el);
  const tag = tagOf(el);
  return { name: labelOf(el) || text || tag, tag, text };
}

const clear = (color: string): boolean => color === '' || color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
const none = (value: string): boolean => value === '' || value === 'none';
const above0 = (length: string): boolean => Number.parseFloat(length) > 0;

function edged(cs: CSSStyleDeclaration, side: string): boolean {
  if (above0(cs.getPropertyValue(`padding-${side}`))) return true;
  const style = cs.getPropertyValue(`border-${side}-style`);
  return !none(style) && style !== 'hidden' && above0(cs.getPropertyValue(`border-${side}-width`));
}

/** Nothing of the element's own to see. */
function plain(el: Element): boolean {
  const cs = getComputedStyle(el);
  if (!clear(cs.backgroundColor) || !none(cs.backgroundImage) || !none(visibleShadow(cs.boxShadow))) return false;
  return !SIDES.some((side) => edged(cs, side));
}

const unnamed = (el: Element): boolean => !['id', 'role', 'aria-label'].some((name) => real(el, 'hasAttribute')(name));

/** The child a wrapper is folded into, or null for an element that keeps its own row. */
function wrapped(el: Element, inside: (el: Element) => Element[]): Element | null {
  const name = nameOf(el);
  if (name !== 'div' && name !== 'span') return null;
  const [child, second] = inside(el);
  if (!child || second || !unnamed(el) || ownText(el)) return null;
  return plain(el) ? child : null;
}

/** The elements from this one up to a child of the body, or none if it isn't in the body. */
function wayTo(el: Element | null, body: Element): Element[] {
  const way: Element[] = [];
  for (let at = el; at; at = parentOf(at)) {
    if (at === body) return way;
    // What is inside a drawing has no row: the way ends at the drawing.
    if (LEAVES.has(nameOf(at))) way.length = 0;
    way.push(at);
  }
  return [];
}

class Reading {
  readonly rows: TreeRow[] = [];
  omitted = 0;
  private readonly open = new Set<Element>();
  /** What is never folded. */
  private readonly targets = new Set<Element>();
  /** What is never cut off: the targets and what is above them. */
  private readonly way = new Set<Element>();
  private readonly folds = new Map<Element, Element | null>();
  private readonly children = new Map<Element, Element[]>();
  /** Rows held for the way. */
  private reserved = 0;

  constructor(
    private readonly registry: Registry,
    body: Element,
    ask: TreeAsk,
  ) {
    for (const id of ask.open.slice(0, MAX_TREE_OPEN)) {
      const el = registry.own(id);
      if (el) this.open.add(el);
    }
    const reveal = wayTo(this.element(ask.reveal), body);
    const keep = wayTo(this.element(ask.keep), body);
    for (const target of [reveal[0], keep[0]]) if (target) this.targets.add(target);
    for (const el of reveal.slice(1)) this.open.add(el);
    this.pin(reveal);
    // A kept element opens nothing, so its way counts only where it shows already.
    if (keep.slice(1).every((el) => this.open.has(el) || this.shownAs(el) !== el)) this.pin(keep);
    this.reserved = [...this.way].filter((el) => this.shownAs(el) === el).length;
  }

  /** `listed`, built once for an element however often it is asked about. */
  private readonly inside = (el: Element): Element[] => {
    let found = this.children.get(el);
    if (!found) {
      found = listed(el);
      this.children.set(el, found);
    }
    return found;
  };

  private element(id: string | undefined): Element | null {
    return id ? this.registry.own(id) : null;
  }

  private pin(way: Element[]): void {
    for (const el of way) this.way.add(el);
  }

  /** The element whose row stands where this one is: itself, or what it is folded into. */
  private shownAs(el: Element): Element {
    let at = el;
    while (!this.targets.has(at)) {
      let child = this.folds.get(at);
      if (child === undefined) {
        child = wrapped(at, this.inside);
        this.folds.set(at, child);
      }
      if (!child) break;
      at = child;
    }
    return at;
  }

  /** Adds the rows of an element's children, and returns how many were past the limit for one element. */
  addChildren(parent: Element, depth: number): number {
    const all = this.inside(parent);
    const taken = all.filter((child, i) => i < MAX_TREE_CHILDREN || this.way.has(child));
    for (const child of taken) this.add(this.shownAs(child), depth);
    return all.length - taken.length;
  }

  private add(el: Element, depth: number): void {
    const held = this.way.has(el);
    if (this.rows.length + (held ? 0 : this.reserved) >= MAX_TREE_ROWS) {
      this.omitted++;
      return;
    }
    if (held) this.reserved--;
    const opens = this.inside(el).length > 0;
    const row = rowFor(this.registry.idOf(el), el, namingOf(el), depth);
    row.open = opens ? this.open.has(el) : null;
    this.rows.push(row);
    if (!row.open) return;
    const more = this.addChildren(el, depth + 1);
    if (more) row.more = more;
  }
}

/** A tag can be any word, `constructor` included, so only the table's own keys count. */
function kindOf(el: Element, text: string): TreeKind {
  const name = nameOf(el);
  if (Object.hasOwn(KINDS, name)) return KINDS[name];
  return text ? 'text' : 'box';
}

function rowFor(id: string, el: Element, { name, tag, text }: Naming, depth: number): TreeRow {
  return {
    id,
    depth,
    kind: kindOf(el, text),
    name: clip(name, MAX_TREE_NAME),
    ...(name !== tag && { tag: clip(tag, MAX_TREE_NAME) }),
    open: null,
    ...(!seen(el) && { hidden: true as const }),
  };
}

const checked = (el: Element, visibilityProperty: boolean): boolean =>
  real(el, 'checkVisibility')?.({ visibilityProperty }) ?? true;

/** Whether an element's place on the page is laid out. `display: contents` has no box, so it goes by its parent's. */
function laidOut(el: Element): boolean {
  if (checked(el, false)) return true;
  if (getComputedStyle(el).display !== 'contents') return false;
  const parent = parentOf(el);
  return !parent || laidOut(parent);
}

/** Seen by a person. The computed style is read only where the browser's check says no. */
function seen(el: Element): boolean {
  if (checked(el, true)) return true;
  const { display, visibility } = getComputedStyle(el);
  if (display !== 'contents' || visibility === 'hidden' || visibility === 'collapse') return false;
  const parent = parentOf(el);
  return !parent || laidOut(parent);
}

/** Every listed element whose name or tag holds the query, open or not, in the page's order. */
function search(body: Element, registry: Registry, query: string): TreeAnswer {
  const rows: TreeRow[] = [];
  let omitted = 0;
  const pending = listed(body).reverse();
  for (let looked = 0; looked < MAX_TREE_LOOKED; looked++) {
    const el = pending.pop();
    if (!el) break;
    const inside = listed(el);
    for (let i = inside.length - 1; i >= 0; i--) pending.push(inside[i]);
    const naming = namingOf(el);
    if (![naming.name, naming.tag].some((s) => s.toLowerCase().includes(query))) continue;
    if (rows.length < MAX_TREE_MATCHES) rows.push(rowFor(registry.idOf(el), el, naming, 0));
    else omitted++;
  }
  return { rows, omitted, ...(pending.length > 0 && { stopped: true as const }) };
}

export function readTree(doc: Document, registry: Registry, ask: TreeAsk): TreeAnswer {
  const body = real(doc, 'body');
  if (!body) return { rows: [], omitted: 0 };
  const query = (ask.query ?? '').slice(0, MAX_TREE_QUERY).trim().toLowerCase();
  if (query) return search(body, registry, query);
  const reading = new Reading(registry, body, ask);
  const more = reading.addChildren(body, 0);
  return { rows: reading.rows, omitted: reading.omitted + more };
}
