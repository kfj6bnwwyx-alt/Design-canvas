// An image of the project's own in a document: `![shot](docs/shot.png)`. Its path is read from the project's root, and
// is checked here once, by the document's parser, and again by the server before it opens anything. Neither trusts the
// other: this is only the shape of a path that may be asked for.

import { CANVAS_FOLDER } from './drafts.ts';

/** What an image file may be, by its extension, and what it's served as. */
export const IMAGE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};

/** The most an image the canvas serves to a document may be. */
export const MAX_IMAGE = 8 * 1024 * 1024;

/** The longest path, and the most folders in it, that is asked for. */
const MAX_PATH = 300;
const MAX_SEGMENTS = 12;

/** Names that say a file holds a secret: it isn't served whatever its extension says. */
const SECRET_NAME =
  /(^|[-_.])(env|secret|secrets|credential|credentials|token|tokens|password|passwords|id_rsa|id_ed25519)([-_.]|$)/i;

const hasControl = (v: string) => [...v].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

/** Whether a folder or file name on the way may be served from: no dot-name (`.git`, `.ssh`, `.env`) but `.canvas`. */
function nameOk(name: string, first: boolean): boolean {
  if (!name || name === '.' || name === '..' || name.endsWith('.') || name.endsWith(' ')) return false;
  if (name.startsWith('.')) return first && name === CANVAS_FOLDER;
  return !SECRET_NAME.test(name);
}

/** The extension of a file's name, lowercased. */
const extensionOf = (name: string): string => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

/**
 * A path in a document's image, as the project's root has it (`docs/shot.png`), or null if it can't be one: it has a
 * scheme, a query, a `..` or a dot-folder in it, a name that says secret, or a file that isn't an image. A leading
 * `./` or `/` is taken off, and `%20` and the like are read once.
 */
export function projectImagePath(raw: string): string | null {
  if (
    !raw ||
    raw.length > MAX_PATH * 3 ||
    hasControl(raw) ||
    /[\\?#]/.test(raw) ||
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(raw)
  )
    return null;
  if (raw.startsWith('//')) return null;
  let path: string;
  try {
    path = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (hasControl(path) || /[\\?#]/.test(path)) return null;
  const segments = path.replace(/^(\.\/|\/)+/, '').split('/');
  if (path.length > MAX_PATH || segments.length > MAX_SEGMENTS) return null;
  if (!segments.every((name, i) => nameOk(name, i === 0))) return null;
  const file = segments.at(-1) ?? '';
  return file.includes('.') && Object.hasOwn(IMAGE_TYPES, extensionOf(file)) ? segments.join('/') : null;
}

/** The type an image path is served as. */
export const imageTypeOf = (path: string): string => IMAGE_TYPES[extensionOf(path)] ?? 'application/octet-stream';

/** Where the canvas serves a project image from. */
export const PROJECT_IMAGE_ROUTE = '/__canvas/api/project-image';

/** The address of a project image on the canvas, for an `<img>`. */
export const projectImageUrl = (path: string): string => `${PROJECT_IMAGE_ROUTE}?path=${encodeURIComponent(path)}`;
