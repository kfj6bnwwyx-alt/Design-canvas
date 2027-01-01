import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CLASS_TOKEN, type ClassSwap, sameUtility } from '../src/shared/directSwap.ts';
import { isFileError, OwnFileTooLarge, readOwnBytes, writesRefusedIn } from './ownFile.ts';
import { isProtectedRoot } from './protectedRoot.ts';
import { decodeUtf8 } from './utf8.ts';

/**
 * The one way the canvas writes to a project's own source (SPEC.md section 6b, "Direct class swaps"). It can only put one
 * class where another of the same utility was, in a file that still says what was read: there is no function here that
 * takes text to write, and there must not be one. The canvas's own files are `ownFile.ts`'s.
 */

/** The largest file it writes, and reads for that. */
export const MAX_SOURCE_FILE = 2 * 1024 * 1024;

/** Templates and the scripts that hold them. Never a stylesheet, data, or a language whose `class` is something else. */
const SOURCE_EXTENSIONS = new Set(
  (
    'js jsx mjs cjs ts tsx mts cts vue svelte astro marko riot html htm xhtml mdx hbs handlebars mustache ejs njk ' +
    'liquid twig jinja j2 erb php cshtml razor eex heex leex templ gohtml tmpl'
  ).split(' '),
);

/** Whether a file's name is one of a template, or of a script that can hold one. */
export const isSourceName = (file: string): boolean =>
  SOURCE_EXTENSIONS.has(path.posix.extname(file).slice(1).toLowerCase());

/** Templates in which an `@` starts code (Razor, Blade), so no class with one is written there. */
const AT_IS_CODE = /\.(?:cshtml|razor|php)$/i;

/** Why a file isn't read or written, in words that go after "Not written: ". */
export const SOURCE_REFUSED = {
  root: 'the project is a home or root folder',
  path: "it isn't a file of the project the canvas may change",
  missing: 'there is no such file, or it is reached through a link',
  readOnly: 'the file is read-only',
  size: 'the file is too large',
  encoding: "the file isn't UTF-8 text",
  changed: 'the file changed since it was searched',
  at: 'the new class has an `@`, which starts code in this kind of file',
  swap: "the classes aren't where they were found, or aren't a swap",
} as const;
export type SourceRefusal = keyof typeof SOURCE_REFUSED;
type Refused = { refused: SourceRefusal };

/** A source file as it was read. */
export interface SourceText {
  text: string;
  /** Of its bytes: what `swapInSourceFile` must find unchanged. */
  hash: string;
}

/** One class to replace; `offset` is where `from` starts in the text `readSourceFile` gave. */
export interface PlacedSwap extends ClassSwap {
  offset: number;
}

/** The hash a file is known by between a search and a write. */
export const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/**
 * Whether a path, relative and with `/`, names a source file of the project: nothing absolute or upwards, nothing in a
 * hidden folder (`.canvas`, `.git`) or a package's, whatever the case it is written in.
 */
function isSourcePath(rel: string): boolean {
  if (typeof rel !== 'string' || rel.includes('\\') || rel.includes('\0') || path.isAbsolute(rel)) return false;
  const parts = rel.split('/');
  const fine = parts.every((part) => part !== '' && !part.startsWith('.') && part.toLowerCase() !== 'node_modules');
  return fine && isSourceName(rel);
}

/** Why nothing under this root, or at this path, is the canvas's to change; null when it may be. */
function whyNotThere(root: string, rel: string): SourceRefusal | null {
  if (writesRefusedIn(root) || isProtectedRoot(root)) return 'root';
  return isSourcePath(rel) ? null : 'path';
}

/** The file's bytes, never through a link at it or on the way to it. */
async function bytesOf(root: string, rel: string): Promise<{ bytes: Buffer } | Refused> {
  try {
    const bytes = await readOwnBytes(root, path.join(root, rel), MAX_SOURCE_FILE);
    return bytes ? { bytes } : { refused: 'missing' };
  } catch (err) {
    if (err instanceof OwnFileTooLarge) return { refused: 'size' };
    if (isFileError(err)) return { refused: 'missing' };
    throw err;
  }
}

/** A source file's text and hash, or why it can't be one that is written. */
export async function readSourceFile(root: string, rel: string): Promise<SourceText | Refused> {
  const refused = whyNotThere(root, rel);
  if (refused) return { refused };
  const read = await bytesOf(root, rel);
  if ('refused' in read) return read;
  const text = decodeUtf8(read.bytes);
  return text === null ? { refused: 'encoding' } : { text, hash: hashOf(read.bytes) };
}

/** What stands on either side of a whole class in a class list: a space or the list's quote. */
const EDGE = /^[\s"'`]$/;

/** Whether `from` is a whole class at its offset, and `to` one that may stand there. */
function isSwapAt(text: string, { offset, from, to }: PlacedSwap): boolean {
  if (!CLASS_TOKEN.test(from) || !CLASS_TOKEN.test(to) || !sameUtility(from, to)) return false;
  if (!Number.isSafeInteger(offset) || offset < 1 || !text.startsWith(from, offset)) return false;
  return EDGE.test(text[offset - 1]) && EDGE.test(text[offset + from.length] ?? '');
}

/** The text with every swap made, or null if one of them isn't there or two overlap. */
function swapped(text: string, swaps: PlacedSwap[]): string | null {
  const inOrder = [...swaps].sort((a, b) => a.offset - b.offset);
  let out = '';
  let at = 0;
  for (const swap of inOrder) {
    if (swap.offset < at || !isSwapAt(text, swap)) return null;
    out += text.slice(at, swap.offset) + swap.to;
    at = swap.offset + swap.from.length;
  }
  return inOrder.length ? out + text.slice(at) : null;
}

/**
 * Put `text` where the file is, whole, with its permissions, if its bytes are still those of `hash`: looked at again
 * last thing, once the new file is ready beside it.
 */
async function replace(root: string, rel: string, hash: string, text: string): Promise<SourceRefusal | null> {
  const file = path.join(root, rel);
  const tmp = `${file}.${randomUUID()}.tmp`;
  const { mode } = await fs.lstat(file);
  try {
    // `wx` won't write through a link that has the name already.
    await fs.writeFile(tmp, text, { flag: 'wx' });
    await fs.chmod(tmp, mode & 0o7777);
    const now = await bytesOf(root, rel);
    if ('refused' in now) return now.refused;
    if (hashOf(now.bytes) !== hash) return 'changed';
    await fs.rename(tmp, file);
    return null;
  } finally {
    // Gone already once it was renamed.
    await fs.rm(tmp, { force: true });
  }
}

/** Whether this file may be written to: replacing one would get round its being read-only. */
const isWritable = (file: string): Promise<boolean> =>
  fs.access(file, constants.W_OK).then(
    () => true,
    () => false,
  );

/**
 * Replace classes in a source file: all of them, or none. `hash` is what the file was when it was searched, and `swaps`
 * are offsets into the text it had then. Only those classes' characters change, so line endings and a byte-order mark
 * stay. Answers the file's new hash, or why nothing was written.
 */
export async function swapInSourceFile(
  root: string,
  rel: string,
  hash: string,
  swaps: PlacedSwap[],
): Promise<{ hash: string } | Refused> {
  const source = await readSourceFile(root, rel);
  if ('refused' in source) return source;
  if (source.hash !== hash) return { refused: 'changed' };
  if (AT_IS_CODE.test(rel) && swaps.some((swap) => swap.to.includes('@'))) return { refused: 'at' };
  const text = swapped(source.text, swaps);
  if (text === null) return { refused: 'swap' };
  if (!(await isWritable(path.join(root, rel)))) return { refused: 'readOnly' };
  const refused = await replace(root, rel, hash, text);
  return refused ? { refused } : { hash: hashOf(Buffer.from(text)) };
}
