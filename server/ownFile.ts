import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CANVAS_FOLDER } from '../src/shared/drafts.ts';
import { isTemporary, writeWhole } from './wholeFile.ts';

/**
 * Reading and writing the canvas's own files in a project. Those come with a clone, so a link there is the project's
 * doing: `.canvas/drafts/a.html -> ../../.env` would serve a secret, and writing through one would change a file
 * anywhere. So nothing on the way to one of these files may be a link, the file included.
 */

/** A file in the project's `.canvas/`. */
export const canvasFile = (root: string, name: string) => path.join(root, CANVAS_FOLDER, name);

/** More than any of these should hold. One can come with a clone at any size, and reading it whole could stop the canvas. */
export const MAX_OWN_FILE = 32 * 1024 * 1024;

/** A file bigger than it's allowed to be: it's there, so it isn't "no file", but nothing should be made of it. */
export class OwnFileTooLarge extends Error {
  constructor(name: string) {
    super(`${name} is too large for the canvas to read.`);
  }
}

class NotAFile extends Error {
  readonly code = 'EINVAL';
  constructor(name: string) {
    super(`${name} is not a file.`);
  }
}

/** Whether the file system said no, rather than what was read being no use. */
export const isFileError = (err: unknown): boolean => typeof (err as NodeJS.ErrnoException).code === 'string';

/** Windows has no such flag, and making a link there takes more than a clone. */
const NO_LINKS = constants.O_NOFOLLOW ?? 0;

/** Windows has no such flag, and no such files. */
const NO_WAIT = constants.O_NONBLOCK ?? 0;

/** Whether `dir` really is that folder of the project, with no link on the way to it. */
export async function isRealFolder(root: string, dir: string): Promise<boolean> {
  const [realRoot, realDir] = await Promise.all([fs.realpath(root), fs.realpath(dir)]);
  return realDir === path.join(realRoot, path.relative(root, dir));
}

/** There's nothing there, or a link where we won't follow one. Anything else, like no permission, isn't "no file". */
const isAbsent = (err: unknown) =>
  ['ENOENT', 'ENOTDIR', 'ELOOP', 'EISDIR'].includes((err as NodeJS.ErrnoException).code ?? '');

/** Run this with an open file, or answer `none` if there's no file or it can't be trusted to be what it's called. */
async function withOwnFile<T>(root: string, file: string, none: T, use: (h: fs.FileHandle) => Promise<T>): Promise<T> {
  try {
    if (!(await isRealFolder(root, path.dirname(file)))) return none;
    const handle = await fs.open(file, constants.O_RDONLY | NO_LINKS);
    try {
      return await use(handle);
    } finally {
      await handle.close();
    }
  } catch (err) {
    if (isAbsent(err)) return none;
    throw err;
  }
}

/**
 * A file's text, or null if there's none or it can't be trusted to be what it's called. A file that's there but can't
 * be read, or is over `max` bytes, throws: taking it for empty would have the next save replace it.
 */
export const readOwnFile = (root: string, file: string, max = MAX_OWN_FILE): Promise<string | null> =>
  withOwnFile<string | null>(root, file, null, async (handle) => {
    if ((await handle.stat()).size > max) throw new OwnFileTooLarge(path.relative(root, file));
    return handle.readFile('utf8');
  });

/**
 * A file's bytes, under the same rules as `readOwnFile`: no link in the folders on the way or at the file, none read
 * that isn't a plain file, and one over `max` bytes throws `OwnFileTooLarge`. Null if there's none. For a file anywhere in
 * the project that the caller has already decided may be served (`server/routes/projectImage.ts`).
 */
export const readOwnBytes = (root: string, file: string, max: number): Promise<Buffer | null> =>
  withOwnFile<Buffer | null>(root, file, null, async (handle) => {
    const stat = await handle.stat();
    if (!stat.isFile()) return null;
    if (stat.size > max) throw new OwnFileTooLarge(path.relative(root, file));
    return handle.readFile();
  });

/** The text of one of the project's files that isn't the canvas's, which can be any size too. */
export async function readProjectFile(file: string, max = MAX_OWN_FILE): Promise<string> {
  // It may be a link, and a clone's can lead to a device: one that never ends, or a pipe that nothing is said on.
  const handle = await fs.open(file, constants.O_RDONLY | NO_WAIT);
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new NotAFile(file);
    if (stat.size > max) throw new OwnFileTooLarge(file);
    // No more than that is read either: some files of the system's say they hold nothing.
    const parts: Buffer[] = [];
    for await (const part of handle.createReadStream({ end: max, autoClose: false })) parts.push(part);
    const bytes = Buffer.concat(parts);
    if (bytes.length > max) throw new OwnFileTooLarge(file);
    return bytes.toString('utf8');
  } finally {
    await handle.close();
  }
}

/** The end of a log, up to `bytes` of it, and how long the whole file is. */
export const readOwnTail = (root: string, file: string, bytes: number) =>
  withOwnFile(root, file, { text: '', size: 0 }, async (handle) => {
    const { size } = await handle.stat();
    const length = Math.min(size, bytes);
    const buf = Buffer.alloc(length);
    await handle.read(buf, 0, length, size - length);
    return { text: buf.toString('utf8'), size };
  });

/** The names in one of these folders; none if it's a link. */
export async function listOwnFolder(root: string, dir: string): Promise<string[]> {
  try {
    return (await isRealFolder(root, dir)) ? await fs.readdir(dir) : [];
  } catch (err) {
    if (isAbsent(err)) return [];
    throw err;
  }
}

/** A folder `.canvas/` was refused for (protectedRoot.ts): nothing is written there, though the board goes on in memory. */
export class CanvasFolderRefused extends Error {
  constructor(root: string) {
    super(
      `${root} is a home or root folder, so nothing was saved there. Start the canvas with --project to keep its files.`,
    );
  }
}

const refused = new Set<string>();

/** From now on, nothing is written under `root`; `false` takes it back (the canvas that refused it closed). */
export function refuseWritesIn(root: string, on = true): void {
  if (on) refused.add(root);
  else refused.delete(root);
}

/** Whether nothing is to be written under `root`. The guard on the project's source (sourceFile.ts) goes by it too. */
export const writesRefusedIn = (root: string): boolean => refused.has(root);

/** Make a folder of the project, a step at a time: going through a link would make folders wherever it leads. */
export async function makeOwnFolder(root: string, dir: string): Promise<void> {
  if (refused.has(root)) throw new CanvasFolderRefused(root);
  let at = root;
  for (const part of path.relative(root, dir).split(path.sep).filter(Boolean)) {
    at = path.join(at, part);
    await fs.mkdir(at).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'EEXIST') throw err;
    });
    if ((await fs.lstat(at)).isSymbolicLink())
      throw new Error(`${path.relative(root, at)} is a link, so it wasn't written.`);
  }
}

/** Replace a file whole, so a reader never sees half of it. Refuses a folder that's a link. */
export async function writeOwnFile(root: string, file: string, text: string): Promise<void> {
  await makeOwnFolder(root, path.dirname(file));
  await writeWhole(file, text);
}

/** One written to since is left: it may be another canvas's on this project, being written now. */
const STALE_AFTER = 30_000;
/** Folders in `.canvas/` go no deeper than this: `drafts/.removed/`. */
const DEEPEST = 3;

/** Take away what writes left in `.canvas/` when a canvas went down part way. Follows no link, and removes plain files only. */
export async function clearStaleTemporaries(root: string, now = Date.now()): Promise<void> {
  const clear = async (dir: string, depth: number): Promise<void> => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const at = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < DEEPEST) await clear(at, depth + 1);
      else if (entry.isFile() && isTemporary(entry.name)) {
        const written = (await fs.lstat(at).catch(() => null))?.mtimeMs ?? now;
        if (now - written > STALE_AFTER) await fs.rm(at, { force: true }).catch(() => {});
      }
    }
  };
  const folder = path.join(root, CANVAS_FOLDER);
  if (await isRealFolder(root, folder).catch(() => false)) await clear(folder, 0);
}

/** Add to the end of a log, creating it if need be. Refuses a link, at the file or on the way to it. */
export async function appendOwnFile(root: string, file: string, text: string): Promise<void> {
  await makeOwnFolder(root, path.dirname(file));
  const handle = await fs.open(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | NO_LINKS, 0o644);
  try {
    await handle.appendFile(text);
  } finally {
    await handle.close();
  }
}

/**
 * Give one of these files a new name, which must not be taken: a file already there is never replaced. Refuses a file
 * that's a link, or a folder on the way that is one. Throws ENOENT when there's no such file, EEXIST when the name is taken.
 */
export async function renameOwnFile(root: string, from: string, to: string): Promise<void> {
  for (const dir of new Set([path.dirname(from), path.dirname(to)])) {
    if (!(await isRealFolder(root, dir)))
      throw new Error(`${path.relative(root, dir)} is a link, so nothing was renamed.`);
  }
  if (!(await fs.lstat(from)).isFile())
    throw Object.assign(new Error(`${path.relative(root, from)} isn't a file.`), { code: 'ENOENT' });
  // A hard link fails rather than replace what's there; a file system without them copies, which fails the same way.
  await fs.link(from, to).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'EEXIST') throw err;
    return fs.copyFile(from, to, constants.COPYFILE_EXCL);
  });
  await fs.rm(from);
}

/** Delete a file, or a link standing in for one, without going through a folder that's a link. */
export async function removeOwnFile(root: string, file: string): Promise<void> {
  if (await isRealFolder(root, path.dirname(file)).catch(() => false)) await fs.rm(file, { force: true });
}

/** The name a file set aside gets: `board.json.unreadable`, then `board.json.2.unreadable`, `board.json.3.unreadable`... */
const keptName = (file: string, n: number): string => (n === 1 ? `${file}.unreadable` : `${file}.${n}.unreadable`);

/** The text of a kept copy, or null when there's none or it can't be read: a copy that can't be compared is never replaced. */
const keptText = (root: string, kept: string): Promise<string | null> => readOwnFile(root, kept).catch(() => '\0');

/**
 * Move a file that can't be read out of the way, keeping what it held: the next save would replace it otherwise, and a
 * merge conflict is often all that's wrong with it. A copy kept before is never replaced by one that says something
 * else: this one takes the next free name. The same text again is already kept. Returns the kept name, relative to the
 * project.
 */
export async function setAsideOwnFile(root: string, file: string): Promise<string> {
  const text = await readOwnFile(root, file).catch(() => null);
  for (let n = 1; ; n++) {
    const kept = keptName(file, n);
    const there = await keptText(root, kept);
    if (there === null) {
      // The name is free (a hard link fails rather than replace, so a copy made in the meantime isn't either).
      const taken = await renameOwnFile(root, file, kept).then(
        () => false,
        (err: NodeJS.ErrnoException) => {
          if (err.code === 'EEXIST') return true;
          throw err;
        },
      );
      if (!taken) return path.relative(root, kept);
    } else if (text !== null && there === text) {
      await removeOwnFile(root, file);
      return path.relative(root, kept);
    }
  }
}

/**
 * What's in `.canvas/` that's one person's rather than the project's. Measured heights (`fits.json`) are one machine's:
 * they follow its fonts and change whenever a page does, so in git they would show a change at every look.
 */
export const LOCAL_FILES = [
  'claude.json*',
  'asked.json',
  'edits.json',
  'doc-cards.json',
  '*.unreadable',
  '*.damaged',
  'snapshots/',
  'fits.json',
  'board-stamp.json',
  'running-*.json',
  '*.tmp',
];

/** The rest of `.canvas/` is shared through git; these aren't. Adds to a `.gitignore` that's already there. */
export async function keepLocalFilesOutOfGit(root: string): Promise<void> {
  const file = canvasFile(root, '.gitignore');
  const text = (await readOwnFile(root, file)) ?? '';
  const lines = text.split(/\r?\n/);
  const missing = LOCAL_FILES.filter((name) => !lines.includes(name));
  if (!missing.length) return;
  const start = text && !text.endsWith('\n') ? `${text}\n` : text;
  await writeOwnFile(root, file, `${start}${missing.join('\n')}\n`);
}
