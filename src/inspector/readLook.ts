// Reads how a piece of the page looks, inside and out (src/shared/placeLook.ts), to compare with how it looks later or
// how another does. Nothing a person typed and nothing marked private is read. What can't be read whole says so.

import {
  LOOK_PROPS,
  type LookElement,
  MAX_LOOK_ELEMENTS,
  MAX_LOOK_STYLE,
  MAX_LOOK_VALUE,
  type PlaceLook,
  type Unread,
  whole,
} from '../shared/placeLook.ts';
import type { NameProp } from '../shared/protocol.ts';
import { missingFonts } from './missingFonts.ts';
import { markedPrivate, underPrivate } from './pagePrivate.ts';
import { counts } from './similarMarks.ts';
import { styleValue } from './snapshot.ts';
import { real } from './unshadowed.ts';

/** How many nodes and how many characters of one are looked at. */
const MAX_NODES = 5000;
const MAX_WORDS = 50_000;

/** What shows something this can't read: a page of its own, or what a script or a film draws. */
const CLOSED = new Set(['iframe', 'frame', 'object', 'embed', 'canvas', 'video', 'audio']);
/** What a person fills in: how it looks is read, what it holds isn't. */
const FIELDS = new Set(['input', 'textarea', 'select', 'output']);
/** What draws, by the attribute that says what. */
const DRAWN: Record<string, string[]> = {
  img: ['src'],
  image: ['href', 'xlink:href'],
  use: ['href', 'xlink:href'],
  path: ['d'],
  polygon: ['points'],
  polyline: ['points'],
};

/** What has several addresses, for several screens. */
const DRAWN_SETS: Record<string, string> = { source: 'srcset' };

/** Laid out in a line of text, so that its words join those beside it. */
const inLine = (display: string): boolean => /^(inline|contents|ruby)/.test(display);

/** What the page itself writes in a field: never what a person typed, nor what was picked. */
function saidByField(el: Element): string {
  const get = real(el, 'getAttribute');
  const isButton = /^(submit|button|reset)$/i.test(get('type') ?? '');
  return ` ${(real(el, 'localName') === 'input' && isButton && get('value')) || get('placeholder') || ''} `;
}

/** What is the colour of the words unless a page gives it one: told as that, so that one change is told once. */
const FOLLOWS = new Set<string>(['outline-color', 'text-decoration-color', '-webkit-text-fill-color']);

/** One of `LOOK_PROPS` of an element. */
function lookValue(el: Element, cs: CSSStyleDeclaration, prop: string): string {
  if (prop.startsWith('::')) return drawnBy(el, prop);
  const value = styleValue(cs, prop as NameProp);
  return FOLLOWS.has(prop) && value === cs.color ? 'currentcolor' : value;
}

const DRAWN_HOW =
  'color background-color background-image background-size background-position width height display opacity transform border-width border-style border-color border-radius box-shadow filter mask-image font-size font-family font-weight'.split(
    ' ',
  );

/** What a stylesheet draws before or after an element's words: `none`, or what and how. */
function drawnBy(el: Element, pseudo: string): string {
  const cs = getComputedStyle(el, pseudo);
  const what = cs.getPropertyValue('content');
  if (!what || what === 'none' || what === 'normal') return 'none';
  return [what, ...DRAWN_HOW.map((prop) => cs.getPropertyValue(prop))].join(' ');
}

const round = (n: number): number => Math.round(n * 100) / 100;

class LookReader {
  private readonly elements: LookElement[] = [];
  private readonly styles = new Map<string, number>();
  private readonly pictures: string[] = [];
  private readonly sets: string[] = [];
  private readonly seen: Element[] = [];
  private readonly links: string[] = [];
  private readonly words: string[] = [];
  private unread: Unread | undefined;
  private nodes = 0;
  private chars = 0;
  private readonly from: DOMRect;
  /** It is in something private: only its own box and styles are read. */
  private readonly isPrivate: boolean;

  constructor(
    private readonly root: Element,
    private readonly wears: (el: Element) => boolean,
  ) {
    this.from = root.getBoundingClientRect();
    this.isPrivate = underPrivate(root);
  }

  read(): PlaceLook {
    this.visit(this.root, 0, 0, 0);
    if (this.isPreviewed()) this.unread = 'preview';
    const { elements, pictures, sets, links, unread } = this;
    const fonts = missingFonts(this.seen);
    return {
      elements,
      styles: [...this.styles.keys()].map((key) => JSON.parse(key)),
      words: whole(this.words.join('').replace(/\s+/g, ' ').trim()),
      pictures,
      links,
      ...(sets.length && { sets }),
      ...(fonts.length && { fonts }),
      ...(unread && { unread }),
    };
  }

  /**
   * Whether an edit's preview is on it, on what it is in, or on anything in it, read or not. It comes before any other
   * reason: what else is seen to differ is so whatever wasn't read, but not where a preview was in one look alone.
   */
  private isPreviewed(): boolean {
    for (let up: Element | null = this.root; up; up = real(up, 'parentElement')) if (this.wears(up)) return true;
    return [...real(this.root, 'querySelectorAll')('*')].some(this.wears);
  }

  private miss(why: Unread): void {
    this.unread ??= why;
  }

  /** `left` and `top`: how far what it is in is scrolled, which is no part of how it looks. */
  private visit(el: Element, depth: number, left: number, top: number): void {
    if (this.elements.length >= MAX_LOOK_ELEMENTS) {
      this.miss('long');
      return;
    }
    const cs = getComputedStyle(el);
    this.elements.push({
      tag: real(el, 'localName').slice(0, MAX_LOOK_VALUE),
      depth,
      box: this.boxOf(el, left, top),
      style: this.styleOf(el, cs),
    });
    if (this.isShut(el)) return;
    this.seen.push(el);
    this.addAddresses(el);
    if (FIELDS.has(real(el, 'localName'))) this.addWords(saidByField(el));
    // Of one that isn't shown nothing is, whatever is in it.
    else if (cs.display !== 'none') this.addInside(el, depth, left, top, inLine(cs.display) ? '' : ' ');
  }

  private addInside(el: Element, depth: number, left: number, top: number, gap: string): void {
    this.words.push(gap);
    this.inside(el, depth, left + (real(el, 'scrollLeft') || 0), top + (real(el, 'scrollTop') || 0));
    this.words.push(gap);
  }

  /** Whether what is in it is not for reading, or can't be. */
  private isShut(el: Element): boolean {
    if (this.isPrivate || markedPrivate(el)) this.miss('private');
    else if (CLOSED.has(real(el, 'localName')) || real(el, 'shadowRoot')) this.miss('closed');
    else return false;
    return true;
  }

  private inside(el: Element, depth: number, left: number, top: number): void {
    for (let node = real(el, 'firstChild'); node; node = real(node, 'nextSibling')) {
      if (++this.nodes > MAX_NODES || this.chars > MAX_WORDS) {
        this.miss('long');
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) this.addWords(node.nodeValue ?? '');
      else if (node.nodeType !== Node.ELEMENT_NODE) continue;
      else if (real(node as Element, 'localName') === 'br') this.words.push(' ');
      else if (counts(node as Element)) this.visit(node as Element, depth + 1, left, top);
    }
  }

  private addWords(text: string): void {
    this.chars += text.length;
    this.words.push(text.slice(0, MAX_WORDS + 1));
  }

  private addAddresses(el: Element): void {
    const tag = real(el, 'localName');
    const get = real(el, 'getAttribute');
    for (const name of DRAWN[tag] ?? []) {
      const value = get(name);
      if (value) this.pictures.push(whole(value.trim()));
    }
    const set = DRAWN_SETS[tag] && get(DRAWN_SETS[tag]);
    if (set) this.sets.push(whole(set.trim()));
    const link = tag === 'a' ? get('href') : null;
    if (link) this.links.push(whole(link.trim()));
  }

  private boxOf(el: Element, left: number, top: number): LookElement['box'] {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [round(x - this.from.x + left), round(y - this.from.y + top), round(width), round(height)];
  }

  private styleOf(el: Element, cs: CSSStyleDeclaration): number {
    const key = JSON.stringify(LOOK_PROPS.map((prop) => whole(lookValue(el, cs, prop), MAX_LOOK_STYLE)));
    const had = this.styles.get(key) ?? this.styles.size;
    this.styles.set(key, had);
    return had;
  }
}

/** `wears`: whether an element has the preview of an edit on it, which would hide what the page itself has. */
export const readLook = (el: Element, wears: (el: Element) => boolean = () => false): PlaceLook =>
  new LookReader(el, wears).read();
