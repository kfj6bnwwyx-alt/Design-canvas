// The pictures a last-seen snapshot carries in itself (SPEC.md, "Last-seen snapshots"). The app's own images are gone
// while it's down, which is when a snapshot is shown, so as many as fit go in as data: the ones in view first, then down
// the page, each within its own limit and all within the snapshot's. The rest stay links and come back with the app.
// Each address is fetched once a page (`rememberedImages`), and a canvas too big to keep is written out again only when
// its size changes. A canvas that reads back blank (WebGL without `preserveDrawingBuffer`) is left out, not kept as a
// blank picture.

import { MAX_SNAPSHOT_IMAGE, MAX_SNAPSHOT_IMAGES } from '../shared/snapshots.ts';

export interface ImageBudget {
  total: number;
  each: number;
}

const DEFAULT_BUDGET: ImageBudget = { total: MAX_SNAPSHOT_IMAGES, each: MAX_SNAPSHOT_IMAGE };

/** How a picture's data is read; a test stands in for it. */
export type ReadImage = (url: string, max: number) => Promise<string | null>;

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
  /** Whether it reads back with nothing on it. */
  blank: (canvas: HTMLCanvasElement) => boolean;
  /** Canvases found too big to keep, by the size they had then. */
  tooBig: WeakMap<HTMLCanvasElement, string>;
}

/** Where a canvas's size is checked against what it was when it was found too big. */
const sizeOf = (canvas: HTMLCanvasElement) => `${canvas.width}x${canvas.height}`;

/**
 * Whether a canvas reads back with nothing on it: drawn small, every pixel see-through. A WebGL canvas that doesn't keep
 * its drawing reads back so once the frame is shown. Throws for one tainted by another site's image.
 */
export function blankCanvas(canvas: HTMLCanvasElement): boolean {
  const probe = document.createElement('canvas');
  probe.width = 8;
  probe.height = 8;
  const ctx = probe.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(canvas, 0, 0, 8, 8);
  const pixels = ctx.getImageData(0, 0, 8, 8).data;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 0) return false;
  return true;
}

const CANVASES: CanvasOptions = { blank: blankCanvas, tooBig: new WeakMap() };

/** A `<canvas>`'s picture, or null when it's tainted by another site's image, empty, blank, or too big. */
export function canvasData(canvas: HTMLCanvasElement, max: number, o: CanvasOptions = CANVASES): string | null {
  if (!canvas.width || !canvas.height || o.tooBig.get(canvas) === sizeOf(canvas)) return null;
  try {
    if (o.blank(canvas)) return null;
    const data = canvas.toDataURL('image/png');
    if (data.length > max) o.tooBig.set(canvas, sizeOf(canvas));
    return data.startsWith('data:image/') && data.length <= max ? data : null;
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
export const fetchImage: ReadImage = async (url, max) => {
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

/** The pictures on the page that fit, as data, by element. */
export async function inlineImages(
  doc: Document,
  read: ReadImage = pageImages,
  budget: ImageBudget = DEFAULT_BUDGET,
): Promise<Map<Element, string>> {
  const out = new Map<Element, string>();
  let left = budget.total;
  const viewport = doc.defaultView?.innerHeight ?? 1000;
  const pictures = viewOrder([...doc.querySelectorAll('img, canvas')], viewport);
  for (const el of pictures) {
    if (left <= 0) break;
    const max = Math.min(budget.each, left);
    const data = el instanceof HTMLCanvasElement ? canvasData(el, max) : await imageData(el, read, max);
    if (!data || data.length > max) continue;
    out.set(el, data);
    left -= data.length;
  }
  return out;
}

function imageData(el: Element, read: ReadImage, max: number): Promise<string | null> {
  const url = el instanceof HTMLImageElement ? addressOf(el) : null;
  return url ? read(url, max) : Promise.resolve(null);
}
