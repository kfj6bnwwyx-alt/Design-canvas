// The folder a board is published to. Publishing again replaces what the last publish wrote, which the marker file
// lists, and nothing else: the folder may hold things of the person's own, such as a CNAME for GitHub Pages.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CANVAS_FOLDER } from '../../src/shared/drafts.ts';
import { Refused } from './refused.ts';

/** In a folder a board was published to, with what that publish wrote. */
export const MARKER = '.canvas-published';
/** GitHub Pages leaves out files and folders starting with `_` otherwise, which a built page can have. */
export const NO_JEKYLL = '.nojekyll';

const MARKER_NOTE =
  'A board published by the canvas (canvas publish). The files it wrote, removed when it publishes here again.';
const MAX_LISTED = 10_000;

const within = (dir: string, p: string) => p === dir || p.startsWith(dir + path.sep);

/** Why the board can't be published to `out` (all absolute), or null when it may be. */
export function outFolderProblem(out: string, project: string, home: string): string | null {
  if (out === path.parse(out).root) return `${out} is the top of the disk.`;
  if (within(out, home)) return `${out} is your home folder, or holds it.`;
  if (within(out, project)) return `${out} is the project's folder, or holds it.`;
  if (within(path.join(project, CANVAS_FOLDER), out)) return `${out} is in the canvas's own folder, ${CANVAS_FOLDER}.`;
  return null;
}

/** A path a publish could have written: inside the folder, plain, and never the marker itself. */
export function isWrittenPath(p: unknown): p is string {
  if (typeof p !== 'string' || !p || p.length > 500 || p.includes('\\') || p.includes('\0')) return false;
  if (p.startsWith('/') || path.posix.normalize(p) !== p) return false;
  return p.split('/').every((part) => part && part !== '.' && part !== '..') && p !== MARKER;
}

export const markerText = (files: string[]): string =>
  `${JSON.stringify({ note: MARKER_NOTE, version: 1, files }, null, 2)}\n`;

/** The files an earlier publish wrote, from its marker; null when the marker can't be read. Anything odd is left alone. */
export function writtenBefore(text: string): string[] | null {
  try {
    const { version, files } = JSON.parse(text) as { version?: unknown; files?: unknown };
    if (version !== 1 || !Array.isArray(files)) return null;
    return files.slice(0, MAX_LISTED).filter(isWrittenPath);
  } catch {
    return null;
  }
}

/** The folders those files were in, deepest first, to remove once they're empty. */
export function foldersOf(files: string[]): string[] {
  const dirs = new Set<string>();
  for (const f of files) {
    for (let d = path.posix.dirname(f); d !== '.'; d = path.posix.dirname(d)) dirs.add(d);
  }
  return [...dirs].sort((a, b) => b.split('/').length - a.split('/').length);
}

const code = (err: unknown) => (err as NodeJS.ErrnoException).code;

/** Remove one file an earlier publish wrote, unless a link on the way would take it out of the folder. */
async function removeWritten(realOut: string, out: string, rel: string): Promise<void> {
  const file = path.join(out, rel);
  try {
    if ((await fs.realpath(path.dirname(file))) !== path.join(realOut, path.dirname(rel))) return;
    if ((await fs.lstat(file)).isDirectory()) return;
    await fs.unlink(file);
  } catch (err) {
    if (code(err) !== 'ENOENT' && code(err) !== 'ENOTDIR') throw err;
  }
}

async function removeEmptyFolder(out: string, rel: string): Promise<void> {
  await fs.rmdir(path.join(out, rel)).catch(() => {}); // not empty, a link, or gone: it stays
}

/** Why the folder can't be published to, found without changing anything, or null. */
export async function checkOutFolder(out: string): Promise<string | null> {
  let entries: string[];
  try {
    entries = await fs.readdir(out);
  } catch (err) {
    if (code(err) === 'ENOENT') return null;
    if (code(err) === 'ENOTDIR') return `${out} is a file, not a folder.`;
    throw err;
  }
  if (!entries.length) return null;
  if (!entries.includes(MARKER))
    return `${out} has files in it that aren't from publishing a board. Pick an empty or new folder.`;
  return writtenBefore(await fs.readFile(path.join(out, MARKER), 'utf8'))
    ? null
    : `${path.join(out, MARKER)} can't be read, so nothing in ${out} can be replaced.`;
}

const lstat = (p: string) =>
  fs.lstat(p).catch((err) => {
    if (code(err) === 'ENOENT') return null;
    throw err;
  });

/** Why a folder on the way to a file can't be written into, or null; folders not there yet are made by the write. */
async function folderProblem(out: string, rel: string): Promise<string | null> {
  const stat = await lstat(path.join(out, rel));
  if (!stat || stat.isDirectory()) return null;
  return stat.isSymbolicLink()
    ? `${path.join(out, rel)} is a link, so nothing was published: writing through it could put files anywhere.`
    : `${path.join(out, rel)} is a file where the board needs a folder, so nothing was published. Move it aside.`;
}

/** Why one name can't be written, or null: it, or a folder on the way to it, is there and isn't the last publish's. */
async function nameProblem(out: string, rel: string, earlier: Set<string>, seen: Set<string>): Promise<string | null> {
  for (const dir of [...foldersOf([rel])].reverse()) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    const problem = await folderProblem(out, dir);
    if (problem) return problem;
  }
  const stat = await lstat(path.join(out, rel));
  if (!stat || (earlier.has(rel) && !stat.isDirectory())) return null;
  return `${path.join(out, rel)} is there already and isn't from a publish, so nothing was published. Move it aside, and publish again.`;
}

/** The first reason any of these names can't be written, checked before anything changes. */
async function namesProblem(out: string, names: string[], earlier: string[]): Promise<string | null> {
  const bad = names.find((n) => !isWrittenPath(n));
  if (bad !== undefined) return `Not a file a publish writes: ${bad}`;
  const before = new Set(earlier);
  const seen = new Set<string>();
  for (const rel of names) {
    const problem = await nameProblem(out, rel, before, seen);
    if (problem) return problem;
  }
  return null;
}

/**
 * Make the folder ready for these names: created, or cleared of what the last publish wrote. Returns why it can't be,
 * or null. Every name is checked first, so a publish that would write over something of the person's own, or through a
 * link, is refused with nothing changed.
 */
export async function prepareOutFolder(out: string, names: string[] = []): Promise<string | null> {
  const problem = await checkOutFolder(out);
  if (problem) return problem;
  const marker = await fs.readFile(path.join(out, MARKER), 'utf8').catch(() => null);
  const files = marker === null ? [] : (writtenBefore(marker) ?? []);
  const nameIssue = await namesProblem(out, names, files);
  if (nameIssue) return nameIssue;
  await fs.mkdir(out, { recursive: true });
  const realOut = await fs.realpath(out);
  for (const rel of files) await removeWritten(realOut, out, rel);
  for (const rel of foldersOf(files)) await removeEmptyFolder(out, rel);
  return null;
}

/** Replace the marker whole: a reader never sees half of it, and renaming replaces a link rather than writing through. */
async function writeMarker(out: string, files: string[]): Promise<void> {
  const tmp = path.join(out, `${MARKER}.${randomUUID()}.tmp`);
  await fs.writeFile(tmp, markerText(files), { flag: 'wx' });
  try {
    await fs.rename(tmp, path.join(out, MARKER));
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

/** Make a file's folder a step at a time, refusing a link on the way, and check it's where it should be. */
async function makeFolder(out: string, realOut: string, relDir: string): Promise<void> {
  if (relDir === '.') return;
  let at = out;
  for (const part of relDir.split('/')) {
    at = path.join(at, part);
    await fs.mkdir(at).catch((err) => {
      if (code(err) !== 'EEXIST') throw err;
    });
    const problem = await folderProblem(out, path.relative(out, at));
    if (problem) throw new Refused(problem);
  }
  if ((await fs.realpath(at)) !== path.join(realOut, relDir))
    throw new Refused(`${at} leads out of ${out}, so nothing more was published.`);
}

async function writeNew(file: string, body: string | Uint8Array): Promise<void> {
  await fs.writeFile(file, body, { flag: 'wx' }).catch((err) => {
    throw code(err) === 'EEXIST'
      ? new Refused(`${file} is there already and isn't from a publish; it was left alone, and the publish stopped.`)
      : err;
  });
}

/**
 * Write the published files. The marker lists only what this publish has written, at every moment: it's rewritten after
 * each file, so a publish that stops halfway leaves a marker the next one can clear by, and never one naming a file of
 * the person's. A stop between writing a file and listing it leaves that one file unlisted, which the next publish
 * refuses to write over, saying which: that's the safe way round. A file that's there already is never written over.
 */
export async function writeOutFolder(out: string, files: Map<string, string | Uint8Array>): Promise<void> {
  const all = new Map(files).set(NO_JEKYLL, '');
  const bad = [...all.keys()].find((n) => !isWrittenPath(n));
  if (bad !== undefined) throw new Refused(`Not a file a publish writes: ${bad}`);
  await fs.mkdir(out, { recursive: true });
  const realOut = await fs.realpath(out);
  const written: string[] = [];
  await writeMarker(out, written);
  for (const [rel, body] of all) {
    await makeFolder(out, realOut, path.posix.dirname(rel));
    await writeNew(path.join(out, rel), body);
    written.push(rel);
    await writeMarker(out, written);
  }
}
