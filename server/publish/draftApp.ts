// Pointing a draft's links to the app at the copies of those files beside the board (appCopy.ts): the stylesheets and
// icons it links, its images, and the addresses in its own styles. What is none of the app's is left as it was.

import { type DefaultTreeAdapterMap, serialize } from 'parse5';
import { parseSrcset, writeSrcset } from '../../src/shared/srcset.ts';
import { parsePage } from '../parsePage.ts';
import type { AppCopier } from './appCopy.ts';
import type { Want } from './appTypes.ts';
import { copySet } from './setCopy.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

const isElement = (node: Node): node is Element => 'attrs' in node;

/** An attribute that is an address, and what is asked of the file it names. */
interface Slot {
  element: Element;
  attr: string;
  /** Which of the element's attributes, when two share the name. */
  at?: number;
  want: Want;
}

const value = (el: Element, name: string): string => el.attrs.find((a) => a.name === name)?.value ?? '';

function linkSlot(el: Element): Slot | null {
  const rel = value(el, 'rel').toLowerCase().split(/\s+/);
  if (rel.includes('stylesheet')) return { element: el, attr: 'href', want: 'css' };
  return rel.includes('icon') ? { element: el, attr: 'href', want: 'image' } : null;
}

/** The elements' own pictures: an `<img>`, a video's poster, an image button and an SVG `<image>`. */
function pictureSlots(el: Element): Slot[] {
  const slot = (attr: string): Slot[] => [{ element: el, attr, want: 'image' }];
  if (el.tagName === 'img') return slot('src');
  if (el.tagName === 'video') return slot('poster');
  if (el.tagName === 'input') return value(el, 'type').toLowerCase() === 'image' ? slot('src') : [];
  // `xlink:href` is `href` to parse5, so one element can have both; each is pointed.
  if (el.tagName !== 'image') return [];
  return el.attrs.flatMap((a, at) => (a.name === 'href' ? [{ element: el, attr: 'href', at, want: 'image' }] : []));
}

/** The addresses to point, and the pieces of style to read for more. */
export interface Found {
  slots: Slot[];
  /** The elements with a set of pictures to choose from: an `<img>`, or a `<source>` of a `<picture>`. */
  sets: Element[];
  /** A `<style>`'s text, or a `style` attribute. */
  styles: Array<{ get: () => string; set: (css: string) => void }>;
}

/** The pieces of a `<style>`'s text. */
function styleText(el: Element, found: Found): void {
  for (const child of el.childNodes) {
    if (child.nodeName !== '#text') continue;
    const text = child as DefaultTreeAdapterMap['textNode'];
    found.styles.push({ get: () => text.value, set: (css) => (text.value = css) });
  }
}

function hasSet(el: Element): boolean {
  const picture = el.tagName === 'source' && el.parentNode?.nodeName === 'picture';
  return (el.tagName === 'img' || picture) && el.attrs.some((a) => a.name === 'srcset');
}

/** What an element holds to point: its address, and its style, in a `<style>` or a `style` attribute. */
function visitElement(el: Element, found: Found): void {
  const slot = el.tagName === 'link' ? linkSlot(el) : null;
  if (slot) found.slots.push(slot);
  found.slots.push(...pictureSlots(el));
  if (hasSet(el)) found.sets.push(el);
  if (el.tagName === 'style') styleText(el, found);
  for (const attr of el.attrs) {
    if (attr.name === 'style') found.styles.push({ get: () => attr.value, set: (css) => (attr.value = css) });
  }
}

function visit(node: Node, found: Found): void {
  if (isElement(node)) visitElement(node, found);
  if ('childNodes' in node) for (const child of node.childNodes) visit(child, found);
  if ('content' in node) visit(node.content, found);
}

/** Every address a page's markup names for its look, and where its styles are. */
export function namedIn(doc: Node): Found {
  const found: Found = { slots: [], sets: [], styles: [] };
  visit(doc, found);
  return found;
}

/** Point the draft's address in a slot at its copy, when it has one; says whether it did. */
async function pointSlot(slot: Slot, app: AppCopier): Promise<boolean> {
  const attr =
    slot.at === undefined ? slot.element.attrs.find((a) => a.name === slot.attr) : slot.element.attrs[slot.at];
  if (!attr) return false;
  const address = await app.address(attr.value, slot.want, 'draft');
  if (address === null) return false;
  attr.value = address;
  return true;
}

async function pointStyle(style: Found['styles'][number], app: AppCopier): Promise<boolean> {
  const before = style.get();
  const after = await app.rewriteSheet(before, 0, 'draft');
  if (after === before) return false;
  style.set(after);
  return true;
}

/**
 * Point a set's candidates at their copies. With none left the set goes, so the plain picture shows: the attribute of
 * an `<img>`, the whole of a `<source>`.
 */
async function pointSet(el: Element, app: AppCopier): Promise<boolean> {
  const attr = el.attrs.find((a) => a.name === 'srcset');
  if (!attr) return false;
  const before = parseSrcset(attr.value);
  const after = await copySet(before, app);
  if (after === before) return false;
  attr.value = writeSrcset(after);
  if (after.length) return true;
  el.attrs = el.attrs.filter((a) => a !== attr);
  const parent = el.parentNode;
  if (el.tagName === 'source' && parent) parent.childNodes = parent.childNodes.filter((c) => c !== el);
  return true;
}

/**
 * The draft with its links to the app's files pointed at the copies, or the draft as it was when none are, and
 * when it can't be read as a page (one nested so deep that the parser runs out of stack).
 */
export async function withAppFiles(html: string, app: AppCopier): Promise<string> {
  try {
    const doc = parsePage(html);
    const found = namedIn(doc);
    const changed = await Promise.all([
      ...found.slots.map((slot) => pointSlot(slot, app)),
      ...found.styles.map((style) => pointStyle(style, app)),
    ]);
    // After the rest, and one at a time: the plain address is what shows if a set has no room.
    for (const el of found.sets) changed.push(await pointSet(el, app));
    return changed.some(Boolean) ? serialize(doc) : html;
  } catch {
    return html;
  }
}
