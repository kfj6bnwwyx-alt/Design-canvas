// A page written out as it shows now, for a last-seen snapshot (SPEC.md, "Last-seen snapshots"): the DOM with no
// script, handler or `javascript:` address in it, stylesheets as text where they can be read, form fields empty
// (pagePrivacy.ts), open shadow roots as declarative ones, a `<canvas>` as the picture it holds, and addresses made whole so they point at the app from wherever the snapshot is served. A token the
// page itself writes into an address or a text is kept as seen. The canvas's own nodes and previews are left out. It's a picture of
// the page to look at, not a page that works. The server takes scripts out again before serving it, whatever it's sent.

import { MAX_SNAPSHOT_ELEMENTS, SCROLL_MARK } from '../shared/snapshots.ts';
import { fieldState, metaContent, secretMeta, secretName, stateBlob, typedText } from './pagePrivacy.ts';
import { adoptedStyles, type CssAssets, sheetText, wholeUrl, wholeUrlsInCss } from './pageSheets.ts';
import type { SharedImages } from './sharedImages.ts';

export interface SerializeOptions {
  /** An element's inline style as the page has it, without the canvas's previews; undefined keeps the attribute. */
  styleOf?: (el: Element) => string | null | undefined;
  /** The canvas's own nodes, left out with everything in them. */
  skip?: (el: Element) => boolean;
  /** Pictures to show as data: an `<img>`'s or a `<canvas>`'s, by element. */
  images?: ReadonlyMap<Element, string>;
  /** Another site's stylesheets the page can't read, as fetched (`remoteSheets`), by `<link>`. */
  sheets?: ReadonlyMap<Element, string>;
  /** What stylesheets and style attributes point at, written in as data: fonts and background images. */
  assets?: CssAssets;
  /** The copies of background images, written once at the end of the body, which `assets.data` points at. */
  shared?: SharedImages;
  /** Another site's stylesheet's text as the snapshot writes it (`FontPlan.remote`). */
  remoteSheet?: (text: string, address: string) => string;
  /** Where the page was scrolled to, marked so the snapshot can open there. */
  scrollY?: number;
  maxElements?: number;
}

export type Serialized = { html: string; elements: number } | { tooMany: number };

/** Never written out: they run, fetch, or show only when scripts don't run. */
const DROPPED = new Set(['script', 'noscript', 'template', 'base', 'object', 'embed', 'portal', 'fencedframe']);
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
/** Their text is the browser's own, not markup. */
const RAW_TEXT = new Set(['style', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext']);
/** Attributes that hold an address. */
const URL_ATTRIBUTES = new Set(['href', 'src', 'poster', 'action', 'formaction', 'xlink:href', 'background', 'cite']);
/** A `<link>` worth keeping: the rest preload, prefetch or prerender. */
const LINK_TYPES = new Set(['stylesheet', 'icon']);

const escapeText = (s: string) => s.replace(/[&<> ]/g, (c) => (c === ' ' ? '&nbsp;' : `&#${c.charCodeAt(0)};`));
const escapeAttr = (s: string) => s.replace(/[&" ]/g, (c) => (c === ' ' ? '&nbsp;' : `&#${c.charCodeAt(0)};`));

// biome-ignore lint/suspicious/noControlCharactersInRegex: what a browser skips at the start of an address
const runsScript = (url: string) => /^javascript:/i.test(url.replace(/[\t\n\r]/g, '').replace(/^[\u0000- ]+/, ''));

class Writer {
  readonly out: string[] = [];
  elements = 0;
  readonly base: string;

  constructor(
    readonly doc: Document,
    readonly o: SerializeOptions,
    readonly max: number,
  ) {
    this.base = doc.baseURI;
  }

  get full(): boolean {
    return this.elements > this.max;
  }
}

/** The page as one HTML document, or how many elements it has when that's more than can be kept. */
export function serializePage(doc: Document, o: SerializeOptions = {}): Serialized {
  const w = new Writer(doc, o, o.maxElements ?? MAX_SNAPSHOT_ELEMENTS);
  w.out.push('<!doctype html>');
  writeElement(w, doc.documentElement);
  if (w.full) return { tooMany: doc.getElementsByTagName('*').length };
  return { html: w.out.join(''), elements: w.elements };
}

function writeElement(w: Writer, el: Element): void {
  if (w.full || leftOut(w, el)) return;
  w.elements++;
  const tag = tagFor(el);
  if (tag === 'style' || (tag === 'link' && el instanceof HTMLLinkElement && el.sheet)) {
    writeSheet(w, el);
    return;
  }
  w.out.push(`<${tag}${attributes(w, el)}>`);
  if (VOID.has(tag)) return;
  if (tag === 'head') writeHeadStart(w);
  writeShadow(w, el);
  writeChildren(w, el, tag);
  if (tag === 'head') w.out.push(adoptedStyles(w.doc, w.base, w.o.assets));
  if (tag === 'body') writeScrollMark(w);
  if (tag === 'body' && w.o.shared) w.out.push(w.o.shared.style());
  w.out.push(`</${tag}>`);
}

function leftOut(w: Writer, el: Element): boolean {
  const tag = el.localName;
  if (DROPPED.has(tag) || w.o.skip?.(el)) return true;
  if (tag === 'meta') return el.hasAttribute('http-equiv');
  if (tag === 'link') return !keptLink(el);
  // An inlined picture stands for every source a `<picture>` offers: a source would win over it.
  if (tag === 'source' && el.parentElement?.localName === 'picture') {
    const img = el.parentElement.querySelector('img');
    return !!img && !!w.o.images?.has(img);
  }
  return false;
}

function keptLink(el: Element): boolean {
  const types = (el.getAttribute('rel') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return types.length > 0 && types.every((t) => LINK_TYPES.has(t));
}

/** A frame keeps its place as an empty box, and a canvas becomes the picture it holds, if it could be read. */
function tagFor(el: Element): string {
  if (el.localName === 'iframe' || el.localName === 'frame') return 'div';
  if (el.localName === 'canvas') return 'img';
  return el.localName;
}

function writeHeadStart(w: Writer): void {
  w.out.push('<meta charset="utf-8">');
}

function writeScrollMark(w: Writer): void {
  const y = Math.round(w.o.scrollY ?? 0);
  if (y > 0)
    w.out.push(
      `<div id="${SCROLL_MARK}" style="position:absolute;left:0;top:${y}px;width:1px;height:1px;pointer-events:none"></div>`,
    );
}

/** A stylesheet as a `<style>` with its rules as text; one that can't be read stays a link to it. */
function writeSheet(w: Writer, el: Element): void {
  const sheet = (el as HTMLStyleElement | HTMLLinkElement).sheet;
  const text = (sheet ? sheetText(sheet, w.base, 0, w.o.assets) : null) ?? remoteText(w, el);
  if (text === null && el.localName === 'link') {
    w.out.push(`<link${attributes(w, el)}>`);
    return;
  }
  const media = el.getAttribute('media');
  const mediaAttr = media ? ` media="${escapeAttr(media)}"` : '';
  const css = text ?? (el.textContent ?? '').replace(/<\/(style)/gi, '<\\/$1');
  w.out.push(`<style${mediaAttr}>${css}</style>`);
}

/** Another site's stylesheet, as text, if it was fetched. */
function remoteText(w: Writer, el: Element): string | null {
  const text = w.o.sheets?.get(el) ?? null;
  const address = (el as HTMLLinkElement).href;
  return text !== null && address && w.o.remoteSheet ? w.o.remoteSheet(text, address) : text;
}

function writeShadow(w: Writer, el: Element): void {
  const root = el.shadowRoot;
  if (!root) return;
  w.out.push('<template shadowrootmode="open">');
  w.out.push(adoptedStyles(root, w.base, w.o.assets));
  for (const child of Array.from(root.childNodes)) writeNode(w, child, '');
  w.out.push('</template>');
}

function writeChildren(w: Writer, el: Element, tag: string): void {
  if (typedText(el)) return;
  if (tag === 'div' && el.localName !== 'div') return; // A frame: its page isn't this one's.
  for (const child of Array.from(el.childNodes)) writeNode(w, child, tag);
}

function writeNode(w: Writer, node: Node, parentTag: string): void {
  if (node.nodeType === Node.ELEMENT_NODE) {
    writeElement(w, node as Element);
    return;
  }
  if (node.nodeType !== Node.TEXT_NODE) return;
  const text = node.textContent ?? '';
  w.out.push(RAW_TEXT.has(parentTag) ? text : escapeText(text));
}

function attributes(w: Writer, el: Element): string {
  const parts: string[] = [];
  for (const [name, value] of attributeList(w, el)) {
    parts.push(value === '' ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`);
  }
  return parts.join('');
}

/** The attributes to write: the element's own, cleaned, with fields empty (`fieldState`). */
function attributeList(w: Writer, el: Element): [string, string][] {
  const list = new Map<string, string>();
  for (const attr of Array.from(el.attributes)) {
    const value = cleanAttribute(w, el, attr.name, attr.value);
    if (value !== null) list.set(attr.name, value);
  }
  stateOf(w, el, list);
  return [...list];
}

function cleanAttribute(w: Writer, el: Element, name: string, value: string): string | null {
  const lower = name.toLowerCase();
  if (lower.startsWith('on') || lower === 'srcdoc' || lower === 'integrity') return null;
  if (secretName(name) || stateBlob(name, value)) return '';
  if (lower === 'style') return styleAttribute(w, el, value);
  if (lower === 'srcset') return wholeSrcset(value, w.base);
  if (!URL_ATTRIBUTES.has(lower)) return value;
  if (runsScript(value)) return null;
  return wholeUrl(value, w.base);
}

function styleAttribute(w: Writer, el: Element, value: string): string | null {
  const own = w.o.styleOf?.(el);
  const style = own === undefined ? value : own;
  return style ? wholeUrlsInCss(style, w.base, w.o.assets?.data) : null;
}

function wholeSrcset(value: string, base: string): string {
  return value
    .split(',')
    .map((part) => {
      const [url, ...rest] = part.trim().split(/\s+/);
      return [wholeUrl(url ?? '', base), ...rest].join(' ');
    })
    .join(', ');
}

/** Fields emptied, secrets out of `<meta>`, frames emptied, pictures inlined. */
function stateOf(w: Writer, el: Element, list: Map<string, string>): void {
  fieldState(el, list);
  if (el.localName === 'meta') metaState(el, list);
  else if (el.localName === 'iframe' || el.localName === 'frame') emptyFrame(el, list);
  else if (el.localName === 'img' || el.localName === 'canvas') pictureState(w, el, list);
}

function metaState(el: Element, list: Map<string, string>): void {
  const content = list.get('content');
  if (content === undefined) return;
  if (secretMeta(el)) list.delete('content');
  else list.set('content', metaContent(content));
}

function emptyFrame(el: Element, list: Map<string, string>): void {
  list.delete('src');
  list.delete('name');
  const { width, height } = el.getBoundingClientRect();
  const style = list.get('style') ?? '';
  list.set('style', `${style}${style && !style.trim().endsWith(';') ? ';' : ''}width:${width}px;height:${height}px`);
}

function pictureState(w: Writer, el: Element, list: Map<string, string>): void {
  const data = w.o.images?.get(el);
  if (!data) {
    if (el.localName === 'canvas') list.set('alt', '');
    // A picture left as a link loads at once: a snapshot is looked at whole, and a lazy one waits for a scroll.
    else list.delete('loading');
    return;
  }
  list.set('src', data);
  list.delete('srcset');
  list.delete('sizes');
  list.delete('loading');
  if (el instanceof HTMLImageElement) keepSize(el, list);
  if (el.localName === 'canvas') {
    const { width, height } = el.getBoundingClientRect();
    const style = list.get('style') ?? '';
    list.set('style', `${style}${style && !style.trim().endsWith(';') ? ';' : ''}width:${width}px;height:${height}px`);
  }
}

/**
 * A picture carried as data may be a smaller copy, or a 1x one of a `srcset`: with neither width nor height of its own
 * it takes the size the page's picture had (its natural one, which already counts the density), not the copy's.
 */
function keepSize(img: HTMLImageElement, list: Map<string, string>): void {
  if (list.has('width') || list.has('height') || !img.naturalWidth || !img.naturalHeight) return;
  list.set('width', String(img.naturalWidth));
  list.set('height', String(img.naturalHeight));
}
