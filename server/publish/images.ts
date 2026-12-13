// The project's images that the published documents show, read to be written beside the board.

import { createHash } from 'node:crypto';
import path from 'node:path';
import { projectImagesOf } from '../../src/shared/docImages.ts';
import {
  MAX_PUBLISHED_IMAGE,
  MAX_PUBLISHED_IMAGES,
  MAX_PUBLISHED_IMAGES_BYTES,
  type PublishedImages,
  publishableExtension,
} from '../../src/shared/publishedImages.ts';
import { isFileError, OwnFileTooLarge, readOwnBytes } from '../ownFile.ts';

export interface DocImages {
  /** The files to write, by path in the published folder. */
  files: Map<string, Uint8Array>;
  /** By the path a document uses, the file written for it. */
  map: PublishedImages;
  /** What the person should know about an image that isn't published, so its document shows its alt text. */
  notices: string[];
}

/** Where an image is written: named by its path, so two documents showing one share a file. */
export const publishedImageFile = (projectPath: string): string =>
  `images/${createHash('sha256').update(projectPath).digest('hex').slice(0, 16)}.${publishableExtension(projectPath)}`;

const mb = (bytes: number) => `${bytes / 1024 / 1024} MB`;

/** One image's bytes, or why it isn't published. Read as a document's image is: no link followed, a plain file. */
async function readImage(root: string, projectPath: string): Promise<{ bytes: Buffer } | { why: string }> {
  if (publishableExtension(projectPath) === null)
    return { why: `${projectPath} is an SVG, which isn’t published (it could run a script)` };
  try {
    const bytes = await readOwnBytes(root, path.join(root, ...projectPath.split('/')), MAX_PUBLISHED_IMAGE);
    return bytes ? { bytes } : { why: `${projectPath} isn’t there (or is a link, which isn’t followed)` };
  } catch (err) {
    if (err instanceof OwnFileTooLarge) return { why: `${projectPath} is over ${mb(MAX_PUBLISHED_IMAGE)}` };
    if (isFileError(err)) return { why: `${projectPath} couldn’t be read` };
    throw err;
  }
}

/** Each image the documents show, once, in the order the documents come. */
function imagesShownBy(docs: Map<string, string>): string[] {
  return [...new Set([...docs.values()].flatMap(projectImagesOf))];
}

/**
 * The images the published documents show, by the paths they use. An image that can't be published (an SVG, one that's
 * missing or too big, or one that would take the board past its total) is left out with a notice: its document shows
 * its alt text there, as it does on a board published before images were.
 */
export async function readDocImages(root: string, docs: Map<string, string>): Promise<DocImages> {
  const out: DocImages = { files: new Map(), map: {}, notices: [] };
  let total = 0;
  const left = (why: string) => out.notices.push(`${why}, so its document shows its alt text.`);
  for (const projectPath of imagesShownBy(docs)) {
    if (Object.keys(out.map).length >= MAX_PUBLISHED_IMAGES) {
      left(`The board carries ${MAX_PUBLISHED_IMAGES} images at most; ${projectPath} and any after it are left out`);
      break;
    }
    const read = await readImage(root, projectPath);
    if ('why' in read) left(read.why);
    else if (total + read.bytes.length > MAX_PUBLISHED_IMAGES_BYTES)
      left(`${projectPath} is left out: the images would be over ${mb(MAX_PUBLISHED_IMAGES_BYTES)} together`);
    else {
      total += read.bytes.length;
      const file = publishedImageFile(projectPath);
      out.files.set(file, read.bytes);
      out.map[projectPath] = file;
    }
  }
  return out;
}
