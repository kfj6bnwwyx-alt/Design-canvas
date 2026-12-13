// How a published board's documents get their pictures of the project's own: the file the publisher copied beside the
// board, named in its data by the path the document uses, and nothing for a path it didn't copy (alt text shows).

import type { PublishedImages } from '../shared/publishedImages.ts';

/** The address to draw a document's image from, given its path; empty where the board carries none. */
export const publishedImageUrl =
  (images: PublishedImages = {}) =>
  (path: string): string =>
    Object.hasOwn(images, path) ? images[path] : '';
