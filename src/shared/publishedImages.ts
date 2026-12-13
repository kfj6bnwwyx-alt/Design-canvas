// The project's own images that a published board's documents show (`![shot](docs/shot.png)`): copied into the board's
// `images/` folder, and named in the board's data by the path the document uses. The viewer trusts nothing it fetches,
// so what it reads back is checked here (`parsePublishedImages`).

import { isObject } from './guards.ts';
import { IMAGE_TYPES, projectImagePath } from './projectImage.ts';

/** The most one image may be to be published, in bytes. */
export const MAX_PUBLISHED_IMAGE = 2 * 1024 * 1024;
/** The most the published images may be together, in bytes: one that would pass it is left out. */
export const MAX_PUBLISHED_IMAGES_BYTES = 10 * 1024 * 1024;
/** The most images a board carries. */
export const MAX_PUBLISHED_IMAGES = 100;

/**
 * An image's extension, if it may be published. An SVG may not: a published board is served from one origin, and a
 * script in an image that someone opens by its own address would run there, beside the board's data.
 */
export function publishableExtension(path: string): string | null {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return ext !== 'svg' && Object.hasOwn(IMAGE_TYPES, ext) ? ext : null;
}

/** Where a published image is written: a folder of its own, under a name made of nothing but what it was named. */
export const PUBLISHED_IMAGE_FILE = /^images\/[0-9a-f]{16}\.(png|jpe?g|gif|webp|avif)$/;

/** By the path a document uses: the file in the board's folder. */
export type PublishedImages = Record<string, string>;

/** The images from untrusted JSON: only a path a document could use, to a file only the publisher writes. */
export function parsePublishedImages(v: unknown): PublishedImages {
  const out: PublishedImages = {};
  if (!isObject(v)) return out;
  for (const [path, file] of Object.entries(v)) {
    if (Object.keys(out).length >= MAX_PUBLISHED_IMAGES) break;
    if (projectImagePath(path) !== path || publishableExtension(path) === null) continue;
    if (typeof file === 'string' && PUBLISHED_IMAGE_FILE.test(file)) out[path] = file;
  }
  return out;
}
