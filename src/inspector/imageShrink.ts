// A smaller copy of a picture that is already loaded on the page, for a snapshot to carry when the picture as it is
// won't fit (pageImages.ts): drawn to a canvas at the size it is shown, at the density of the screen the board is on, never above its own, and written out as WebP,
// or as JPEG (PNG where there is transparency) where the browser doesn't give WebP, with quality and then size stepped
// down until it fits. A picture whose pixels can't be read (another site's, without CORS, which taints the canvas) gives
// nothing, and stays a link.

export interface Size {
  width: number;
  height: number;
}

/** The smallest a side may be cut to; under it a picture is no picture. */
const LEAST_SIDE = 12;
/** The most tries at one picture. */
export const MOST_TRIES = 6;
/** The quality of each try, WebP and JPEG. */
const QUALITIES = [0.8, 0.65, 0.5, 0.5, 0.4, 0.4];

/**
 * The size to draw a picture at: the size it is shown at, keeping the picture's own shape (so `object-fit` shows it as it
 * did), never above its own size. Null for a picture that isn't shown.
 */
export function drawSize(natural: Size, shown: Size): Size | null {
  if (!(natural.width > 0 && natural.height > 0 && shown.width > 0 && shown.height > 0)) return null;
  const scale = Math.min(1, Math.max(shown.width / natural.width, shown.height / natural.height));
  return {
    width: Math.max(1, Math.round(natural.width * scale)),
    height: Math.max(1, Math.round(natural.height * scale)),
  };
}

/** The most a picture is drawn at for each pixel it is shown at: past it nobody sees the difference, and it costs. */
const MOST_DENSITY = 3;

/** How many of the screen's pixels there are to one of the page's, as pictures are drawn for it. */
export const drawDensity = (ratio: number): number =>
  Number.isFinite(ratio) ? Math.min(MOST_DENSITY, Math.max(1, ratio)) : 1;

let boardZoom = 1;

/** The board is looked at this far in: pictures are drawn for it from now on. Never back down. Says whether it changed. */
export function drawForZoom(zoom: number): boolean {
  if (!(zoom > boardZoom) || !Number.isFinite(zoom)) return false;
  boardZoom = Math.min(MOST_DENSITY, zoom);
  return true;
}

/** How densely pictures are drawn here: for the screen, and for the zoom the board asked for. */
export const pictureDensity = (): number => drawDensity(window.devicePixelRatio * boardZoom);

/** What a picture is drawn at for a screen of this density, and how much of that is the size it is shown at. */
export function denseSize(natural: Size, shown: Size, density: number): { size: Size; plain: number } | null {
  const size = drawSize(natural, { width: shown.width * density, height: shown.height * density });
  const plain = drawSize(natural, shown);
  return size && plain ? { size, plain: Math.min(1, plain.width / size.width) } : null;
}

export interface Try {
  /** Of the size `drawSize` gave. */
  scale: number;
  quality: number;
}

/**
 * What to try after a try that came to `length` against `max`: smaller by what the data's size is to the room (it follows
 * the area), with a little to spare, and a lower quality. Null once it has been tried enough or would be too small.
 */
export function nextTry(tries: number, last: Try, length: number, max: number, size: Size): Try | null {
  if (tries >= MOST_TRIES) return null;
  const scale = Math.min(last.scale, last.scale * Math.sqrt(max / length) * 0.92);
  if (Math.min(size.width, size.height) * scale < LEAST_SIDE) return null;
  return { scale, quality: QUALITIES[tries] };
}

/**
 * What to try after the first try at the screen's density (`plain` is the size shown, of that): the size the room takes,
 * or, where that is under the size shown, the size shown at full quality, as it would be drawn for a plain screen.
 */
export function afterDense(length: number, max: number, plain: number, size: Size): Try | null {
  const next = nextTry(1, FIRST_TRY, length, max, size);
  return next && next.scale >= plain ? next : { scale: plain, quality: QUALITIES[0] };
}

/** The first try. */
export const FIRST_TRY: Try = { scale: 1, quality: QUALITIES[0] };

type Source = HTMLImageElement | HTMLCanvasElement;

const naturalOf = (el: Source): Size =>
  el instanceof HTMLImageElement
    ? { width: el.naturalWidth, height: el.naturalHeight }
    : { width: el.width, height: el.height };

function shownOf(el: Source): Size {
  const r = el.getBoundingClientRect();
  return { width: r.width, height: r.height };
}

let webp: boolean | undefined;
/** Whether the browser writes WebP. */
function givesWebp(): boolean {
  webp ??= document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
  return webp;
}

function hasTransparency(ctx: CanvasRenderingContext2D, size: Size): boolean {
  const { data } = ctx.getImageData(0, 0, size.width, size.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function read(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** What the browser writes the drawing as: WebP, else PNG for what has transparency and JPEG for what has none. */
function typeFor(ctx: CanvasRenderingContext2D, size: Size): string {
  if (givesWebp()) return 'image/webp';
  return hasTransparency(ctx, size) ? 'image/png' : 'image/jpeg';
}

async function drawn(
  el: Source,
  size: Size,
  scale: number,
): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; size: Size } | null> {
  const to = {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
  const canvas = document.createElement('canvas');
  canvas.width = to.width;
  canvas.height = to.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(el, 0, 0, to.width, to.height);
  return { canvas, ctx, size: to };
}

/**
 * A copy of `el` of at most `max` characters as a data URL, or null where there's none: tainted, not shown, or too much
 * to fit even small. `may` is asked before each try, so nothing is encoded for a page that has come into use.
 */
export async function shrinkPicture(el: Source, max: number, may: () => boolean): Promise<string | null> {
  const dense = denseSize(naturalOf(el), shownOf(el), pictureDensity());
  if (!dense) return null;
  const { size, plain } = dense;
  let attempt: Try | null = FIRST_TRY;
  // One more than the tries at a plain screen's size: the first, at the density.
  for (let tries = plain < 1 ? 0 : 1; attempt && may(); tries++) {
    let data: string;
    try {
      const d = await drawn(el, size, attempt.scale);
      if (!d) return null;
      const blob = await encode(d.canvas, typeFor(d.ctx, d.size), attempt.quality);
      if (!blob) return null;
      data = await read(blob);
    } catch {
      return null; // A tainted canvas.
    }
    if (data.length <= max) return data;
    attempt = tries === 0 ? afterDense(data.length, max, plain, size) : nextTry(tries, attempt, data.length, max, size);
  }
  return null;
}
