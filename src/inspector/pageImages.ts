// The pictures a last-seen snapshot carries in itself (SPEC.md, "Last-seen snapshots"). The app's own images are gone
// while it's down, which is when a snapshot is shown, and a snapshot's page is sandboxed with an origin of its own, which
// some browsers refuse every request from, so every picture goes in as data. The room is shared out (imageShares.ts):
// each gets a share before any a large one. A picture over its allowance is drawn again smaller, at the size it is shown
// (imageShrink.ts, remembered by `ImageMemory`). Only one that can't be read (another site's, without CORS) or can't be
// made to fit stays a link, which comes back with the app.
// Each address is fetched once a page (`rememberedImages`), and a canvas too big to keep is written out again only when
// its size changes. A canvas that reads back exactly as an empty one (WebGL without `preserveDrawingBuffer`) is left
// out, not kept as a blank picture.

import { imageAllowances } from '../shared/imageShares.ts';
import { MAX_SNAPSHOT_IMAGE, MAX_SNAPSHOT_IMAGES } from '../shared/snapshots.ts';
import { ImageMemory } from './imageMemory.ts';
import { drawDensity, shrinkPicture } from './imageShrink.ts';

interface ImageBudget {
  total: number;
  each: number;
}

const DEFAULT_BUDGET: ImageBudget = { total: MAX_SNAPSHOT_IMAGES, each: MAX_SNAPSHOT_IMAGE };

/** How a picture's data is read; a test stands in for it. */
type ReadImage = (url: string, max: number) => Promise<string | null>;

/** In view first, then down the page in document order. */
export function viewOrder<T extends Element>(els: T[], viewport: number): T[] {
  const placed = els.map((el, i) => ({ el, i, top: el.getBoundingClientRect().top }));
  const inView = (top: number) => top >= -viewport && top < viewport;
  placed.sort((a, b) => Number(inView(b.top)) - Number(inView(a.top)) || a.i - b.i);
  return placed.map((p) => p.el);
}

/** A loaded image's address, if it's one that can be fetched again. */
function addressOf(img: HTMLImageElement): string | null {
  const src = img.currentSrc || img.src;
  if (!img.complete || !img.naturalWidth || !/^https?:/i.test(src)) return null;
  return src;
}

export interface CanvasOptions {
  /** What an empty canvas of this size encodes as. */
  empty: (width: number, height: number) => string;
  /** Canvases found too big to keep, by the size they had then. */
  tooBig: WeakMap<HTMLCanvasElement, string>;
}

/** Where a canvas's size is checked against what it was when it was found too big. */
const sizeOf = (canvas: HTMLCanvasElement) => `${canvas.width}x${canvas.height}`;

const encodeEmpty = (width: number, height: number): string => {
  const empty = document.createElement('canvas');
  empty.width = width;
  empty.height = height;
  return empty.toDataURL('image/png');
};

/** `encode`, once for each size: a board's canvases are seldom of many sizes. */
export function emptyCanvasData(encode = encodeEmpty): (width: number, height: number) => string {
  const bySize = new Map<string, string>();
  return (width, height) => {
    const size = `${width}x${height}`;
    let data = bySize.get(size);
    if (data === undefined) {
      if (bySize.size >= 20) bySize.clear();
      data = encode(width, height);
      bySize.set(size, data);
    }
    return data;
  };
}

const CANVASES: CanvasOptions = { empty: emptyCanvasData(), tooBig: new WeakMap() };

/**
 * A `<canvas>`'s picture, or null when it's tainted by another site's image, too big, or reads back exactly as an empty
 * canvas of its size does: nothing drawn, or WebGL that doesn't keep its drawing, which reads back so once the frame is
 * shown. Anything drawn at all, however sparse, differs, so nothing is guessed.
 */
export function canvasData(canvas: HTMLCanvasElement, max: number, o: CanvasOptions = CANVASES): string | null {
  if (!canvas.width || !canvas.height || o.tooBig.get(canvas) === sizeOf(canvas)) return null;
  try {
    const data = canvas.toDataURL('image/png');
    if (data.length > max) o.tooBig.set(canvas, sizeOf(canvas));
    if (!data.startsWith('data:image/') || data.length > max) return null;
    return data === o.empty(canvas.width, canvas.height) ? null : data;
  } catch {
    return null;
  }
}

/** How many addresses are remembered, past which the memory starts again. */
const REMEMBERED = 500;

/**
 * `read`, fetching each address once: an image the cache won't hold, or another site's without CORS, would otherwise
 * be fetched again for every snapshot. A failure is remembered too.
 */
export function rememberedImages(read: ReadImage): ReadImage {
  const seen = new Map<string, Promise<string | null>>();
  return (url, max) => {
    let found = seen.get(url);
    if (!found) {
      if (seen.size >= REMEMBERED) seen.clear();
      found = read(url, MAX_SNAPSHOT_IMAGE);
      seen.set(url, found);
    }
    return found.then((data) => (data && data.length <= max ? data : null));
  };
}

/** Read an image from the browser's cache where it can, as a data URL, if it's no bigger than `max` characters. */
const fetchImage: ReadImage = async (url, max) => {
  try {
    const res = await fetch(url, { cache: 'force-cache', credentials: 'same-origin' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || (blob.size * 4) / 3 > max) return null;
    return await asDataUrl(blob);
  } catch {
    return null; // Another site's, without CORS.
  }
};

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const pageImages = rememberedImages(fetchImage);

/** How a smaller copy is made: of this picture, within this many characters, while `may` says so. */
type Shrink = (el: HTMLImageElement | HTMLCanvasElement, max: number, may: () => boolean) => Promise<string | null>;

const memory = new ImageMemory();

/** The address, shown size and screen's density a copy is remembered by. */
function shrinkKey(el: Element): string | null {
  if (!(el instanceof HTMLImageElement)) return null;
  const r = el.getBoundingClientRect();
  return `${el.currentSrc || el.src}|${Math.round(r.width)}x${Math.round(r.height)}@${drawDensity(window.devicePixelRatio)}`;
}

/** `shrink`, each picture at its shown size made once. */
export function rememberedShrinks(shrink: Shrink = shrinkPicture, kept: ImageMemory = memory): Shrink {
  return async (el, max, may) => {
    const key = shrinkKey(el);
    const known = key === null ? undefined : kept.get(key, max);
    if (known !== undefined) return known;
    const data = await shrink(el, max, may);
    if (key !== null && may()) kept.set(key, data, max);
    return data;
  };
}

export interface InlineOptions {
  /** Elements whose pictures are left out: what a page marks private (pagePrivate.ts). */
  skip?: (el: Element) => boolean;
  /** Addresses of CSS background images that are painted, most important first: they take shares of the room too. */
  backgrounds?: readonly string[];
  shrink?: Shrink;
  /** Whether work may go on: not while the page is in use or arriving. When it says no, what is done is all there is. */
  may?: () => boolean;
}

interface Candidate {
  /** The picture, or null for a background image, which is carried as it is or not at all. */
  el: HTMLImageElement | HTMLCanvasElement | null;
  /** The address of a background image. */
  url?: string;
  /** What it is as it stands, if it was had in the room of one picture. */
  data: string | null;
}

/** A picture as it stands, where it can be had; null for one that can't be read at all or is blank. */
async function candidate(el: Element, read: ReadImage, each: number): Promise<Candidate | null> {
  if (el instanceof HTMLCanvasElement) {
    const data = el.width && el.height ? canvasData(el, each) : null;
    return data ? { el, data } : null;
  }
  const url = el instanceof HTMLImageElement ? addressOf(el) : null;
  return url ? { el: el as HTMLImageElement, data: await read(url, each) } : null;
}

/** Each picture on the page, in the order they matter. */
async function candidates(
  doc: Document,
  read: ReadImage,
  each: number,
  skip?: (el: Element) => boolean,
): Promise<Candidate[]> {
  const viewport = doc.defaultView?.innerHeight ?? 1000;
  const found: Candidate[] = [];
  const els = [...doc.querySelectorAll('img, canvas')].filter((el) => !skip?.(el));
  for (const el of viewOrder(els, viewport)) {
    const c = await candidate(el, read, each);
    if (c) found.push(c);
  }
  return found;
}

/** The picture as data within `allowance`, as it stands or drawn smaller. */
async function fitted(c: Candidate, allowance: number, shrink: Shrink, may: () => boolean): Promise<string | null> {
  if (c.data && c.data.length <= allowance) return c.data;
  return c.el ? shrink(c.el, allowance, may) : null;
}

/** Each background image's data, in the order given; one that can't be read isn't carried. */
async function backgroundCandidates(urls: readonly string[], read: ReadImage, each: number): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const url of urls) {
    const data = await read(url, each);
    if (data) found.push({ el: null, url, data });
  }
  return found;
}

export interface Pictures {
  /** Pictures on the page, as data, by element. */
  images: Map<Element, string>;
  /** Background images, as data, by address. */
  backgrounds: Map<string, string>;
}

/** The pictures on the page that can be carried, as data, by element. */
export async function inlineImages(
  doc: Document,
  read: ReadImage = pageImages,
  budget: ImageBudget = DEFAULT_BUDGET,
  o: InlineOptions = {},
): Promise<Map<Element, string>> {
  return (await inlinePictures(doc, read, budget, o)).images;
}

/** Pictures and background images, sharing the room (`imageAllowances`) in the order they matter. */
export async function inlinePictures(
  doc: Document,
  read: ReadImage = pageImages,
  budget: ImageBudget = DEFAULT_BUDGET,
  o: InlineOptions = {},
): Promise<Pictures> {
  const shrink = o.shrink ?? rememberedShrinks();
  const may = o.may ?? (() => true);
  const out = new Map<Element, string>();
  const backgrounds = new Map<string, string>();
  const found = [
    ...(await candidates(doc, read, budget.each, o.skip)),
    ...(await backgroundCandidates(o.backgrounds ?? [], read, budget.each)),
  ];
  const allowances = imageAllowances(
    found.map((c) => c.data?.length ?? budget.each),
    budget.total,
    budget.each,
  );
  for (const [i, c] of found.entries()) {
    if (!may()) break;
    if (allowances[i] <= 0) continue;
    const data = await fitted(c, allowances[i], shrink, may);
    if (!data || data.length > allowances[i]) continue;
    if (c.el) out.set(c.el, data);
    else if (c.url) backgrounds.set(c.url, data);
  }
  return { images: out, backgrounds };
}
