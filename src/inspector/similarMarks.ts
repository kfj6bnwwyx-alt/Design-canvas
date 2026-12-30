// Show similar in a page (SPEC.md, "Show similar"): finds the elements like the one the board describes, keeps an
// outline on each as the page moves, and tells the board how many there are. What counts as alike is
// src/shared/similar.ts; this reads the page for it. Nothing is written to the page: the outlines are the overlay's.

import type { InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import {
  hasClassesOf,
  hasVariantClasses,
  isLike,
  isVariant,
  type Likeness,
  type Look,
  likenessOf,
  MAX_CLASS,
  MAX_CLASSES,
  MAX_LOOKED,
  MAX_MATCHES,
  MAX_SHAPE,
} from '../shared/similar.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { pageArrived } from './arrival.ts';
import { openRootsIn } from './openRoots.ts';
import { selectorFor } from './selectorFor.ts';
import { watchShadowChanges } from './similarWatch.ts';
import { resolveSelector } from './snapshot.ts';
import { real } from './unshadowed.ts';

/** How deep an element's shape goes. */
const SHAPE_DEPTH = 2;
/** How many children of one element its shape is read from. */
const SHAPE_CHILDREN = 40;
/** How many siblings are compared for the classes that come and go. */
const MAX_SIBLINGS = 200;
/** How many open shadow roots are looked in, beside the page itself. */
const MAX_ROOTS = 300;
/** The page changing, or still arriving, has it counted again after this, or ten times what the last count took. */
const RECOUNT_MS = 300;
const COST_FACTOR = 10;

/** Not part of how an element looks: a last-seen snapshot leaves some of them out, and the page would then differ from it. */
const UNSEEN = new Set(['script', 'style', 'link', 'meta', 'template', 'noscript']);
export const counts = (el: Element): boolean => {
  const name = real(el, 'localName');
  return !UNSEEN.has(name) && !name.startsWith('canvas-inspector');
};

/**
 * The kinds of an element's children, in order: `h2,p,ul(li)`. A run of the same kind is written once, so a list of
 * three is shaped like a list of ten. A drawing (`svg`) is one kind whatever is in it.
 */
export function shapeOf(el: Element, depth = SHAPE_DEPTH): string {
  const kinds: string[] = [];
  for (const child of [...real(el, 'children')].slice(0, SHAPE_CHILDREN)) {
    if (!counts(child)) continue;
    const name = real(child, 'localName');
    const within = depth > 1 && name !== 'svg' ? shapeOf(child, depth - 1) : '';
    const kind = name + (within && `(${within})`);
    if (kinds.at(-1) !== kind) kinds.push(kind);
  }
  return kinds.join(',').slice(0, MAX_SHAPE);
}

const classesOf = (el: Element): string[] =>
  [...new Set(stableClassNames(real(el, 'getAttribute')('class') ?? '').map((c) => c.slice(0, MAX_CLASS)))].slice(
    0,
    MAX_CLASSES,
  );

const lookOf = (el: Element): Look => ({ tag: real(el, 'localName'), classes: classesOf(el), shape: shapeOf(el) });

/** How the selected element is described to the other screens. */
export function describeLikeness(el: Element): Likeness {
  const parent = real(el, 'parentNode') as ParentNode | null;
  const name = real(el, 'localName');
  const siblings = [...(parent ? real(parent, 'children') : [])]
    .filter((s) => s !== el && real(s, 'localName') === name)
    .slice(0, MAX_SIBLINGS);
  return likenessOf(lookOf(el), siblings.map(lookOf));
}

/** Whether an element takes up any room: one in a closed menu is no part of what the person sees, and has no outline. */
function showing(el: Element): boolean {
  const { width, height } = el.getBoundingClientRect();
  return width > 0 || height > 0;
}

export interface Found {
  els: Element[];
  /** How many of them are variants; absent where none are. */
  variants?: number;
  /** A cap was met, so there may be more. */
  capped: boolean;
}

const found = (els: Element[], variants: number, capped: boolean): Found => ({
  els,
  ...(variants && { variants }),
  capped,
});

/** The elements showing on the page that are like the one described, less `except`, in the page and its open shadow roots. */
export function findSimilar(
  like: Likeness,
  except: ReadonlySet<Element | null>,
  shown = showing,
  looked = MAX_LOOKED,
): Found {
  const els: Element[] = [];
  let variants = 0;
  for (const el of candidates(like.tag, looked)) {
    if (el === null) return found(els, variants, true);
    const kind = except.has(el) ? null : kindOf(like, el);
    if (!kind || !shown(el)) continue;
    if (els.length >= MAX_MATCHES) return found(els, variants, true);
    els.push(el);
    if (kind === 'variant') variants++;
  }
  return found(els, variants, false);
}

/** Every element of the tag in the page and its open shadow roots, ending with null if there are more than `looked`. */
function* candidates(tag: string, looked: number): Generator<Element | null> {
  let left = looked;
  for (const root of [document, ...openRootsIn(document, MAX_ROOTS)]) {
    for (const el of root.querySelectorAll(CSS.escape(tag))) {
      if (left-- <= 0) return yield null;
      yield el;
    }
  }
}

/** Whether an element is like the one described, or a variant of it. */
function kindOf(like: Likeness, el: Element): 'like' | 'variant' | null {
  const classes = classesOf(el);
  // The classes first: the shape is the dearer half.
  if (!hasClassesOf(like, classes) && !hasVariantClasses(like, classes)) return null;
  const look = lookOf(el);
  if (isVariant(like, look)) return 'variant';
  return isLike(like, look) ? 'like' : null;
}

type Ask = NonNullable<Extract<ShellMessage, { type: 'show-similar' }>['ask']>;

/** Half the size of the × at a match's top right corner. */
const CROSS = 8;
const onCorner = (r: DOMRect, x: number, y: number) => Math.abs(x - r.right) <= CROSS && Math.abs(y - r.top) <= CROSS;
const currentPage = () => location.pathname + location.search + location.hash;

/** The elements of this page the person has taken out. */
function takenOutHere(except: Ask['except']): Set<Element | null> {
  const here = (except ?? []).filter((t) => t.page === currentPage());
  return new Set(here.map((t) => resolveSelector(t.selector)));
}

export class SimilarMarks {
  private ask: Ask | null = null;
  private els: Element[] = [];
  /** What was like the selected element, beside it, as the app took it out of the page. */
  private beside = new Set<Element>();
  private told = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private cost = 0;
  private unwatch: (() => void) | null = null;

  constructor(
    private readonly send: (msg: InspectorMessage) => void,
    /** Draw an outline over each, and none elsewhere: whether anything changed. */
    private readonly draw: (rects: DOMRect[]) => boolean,
    /** What's selected here, which isn't one of those like it. */
    private readonly selected: () => Element | null,
    private readonly arrived: () => boolean = pageArrived,
    private readonly find: typeof findSimilar = findSimilar,
    private readonly watch: typeof watchShadowChanges = watchShadowChanges,
  ) {}

  /** Outline and count what is like this, or (null) nothing any more. */
  set(ask: Ask | null): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.ask = ask;
    this.told = '';
    this.els = [];
    // Changes inside shadow roots are no change to the document, so they are listened for while something is looked for.
    if (ask) {
      this.unwatch ??= this.watch(() => this.pageChanged());
      this.look(ask);
    } else {
      this.unwatch?.();
      this.unwatch = null;
      this.draw([]);
    }
  }

  /**
   * A press on an outline's × (the corner of a match) asks the board to take that match out; says whether it was one.
   */
  takeAt(x: number, y: number): boolean {
    const el = this.els.findLast((e) => e.isConnected && onCorner(e.getBoundingClientRect(), x, y));
    if (!el) return false;
    this.send({ type: 'similar-taken-out', page: currentPage(), selector: selectorFor(el) });
    return true;
  }

  /** The selected element has left the page: what was there beside it isn't what the app puts in its place. */
  selectedLost(): void {
    this.beside = new Set(this.els);
  }

  /** Whether an element can stand for the one that left: it wasn't there beside it, however alike they are. */
  mayReplace(el: Element): boolean {
    return !this.beside.has(el);
  }

  get active(): boolean {
    return this.ask !== null;
  }

  /** What it has now and the selected element, in the page's order: what a component would be made of. */
  matches(): Element[] {
    if (!this.ask) return [];
    const selected = this.selected();
    const all = [...this.els, ...(selected ? [selected] : [])].filter((el) => el.isConnected);
    return all.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  /** Per frame of the redraw loop: says whether any outline moved. */
  update(): boolean {
    if (!this.ask) return false;
    return this.draw(this.els.filter((el) => el.isConnected).map((el) => el.getBoundingClientRect()));
  }

  /** The page changed: there may be more of them, or fewer. */
  pageChanged(): void {
    if (this.ask) this.lookLater(this.ask);
  }

  private lookLater(ask: Ask): void {
    this.timer ??= setTimeout(
      () => {
        this.timer = undefined;
        this.look(ask);
      },
      Math.max(RECOUNT_MS, this.cost * COST_FACTOR),
    );
  }

  private look(ask: Ask): void {
    const began = performance.now();
    // Left out as they are looked for, so neither the count nor how many are variants has them.
    const leftOut = takenOutHere(ask.except).add(this.selected());
    const { els, variants, capped } = this.find(ask.likeness, leftOut);
    this.cost = performance.now() - began;
    this.els = els;
    this.update();
    // A page still arriving may have more to draw: what it has so far is told as that, and it's counted again.
    const settled = this.arrived();
    if (!settled) this.lookLater(ask);
    this.tell({
      type: 'similar-found',
      requestId: ask.requestId,
      count: els.length,
      ...(variants && { variants }),
      capped,
      settled,
    });
  }

  private tell(msg: InspectorMessage): void {
    const said = JSON.stringify(msg);
    if (said === this.told) return;
    this.told = said;
    this.send(msg);
  }
}
