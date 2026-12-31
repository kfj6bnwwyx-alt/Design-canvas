// Looking through a project's source for the places that hold exactly an element's classes (SPEC.md section 6b). Files are
// read as text, within a budget; whatever may have been missed is said, since one place found is only certain when
// everything was looked at. Reads only.

import type { Dirent } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isBuildFolder } from '../../src/shared/looksGenerated.ts';
import { isCodePath } from '../codeWatch.ts';
import { buildFolderOf, builtProjectFolder, type GeneratedCheck, generatedCheck } from '../detect/generated.ts';
import { MAX_OUTSIDE, outsideCode } from '../detect/outsideCode.ts';
import { attempt, Meter } from '../readBudget.ts';
import { hashOf, isSourceName, readSourceFile } from '../sourceFile.ts';
import { decodeUtf8 } from '../utf8.ts';
import { choose, type Found, SourceLists, type Wanted } from './candidates.ts';
import { lineOf } from './classLiterals.ts';
import type { SearchOutcome, SolePlace } from './swapPlan.ts';
import { isCommented } from './tags.ts';

/** What one search may use. Past any of them it stops, and is certain of nothing. */
export interface Budget {
  files: number;
  bytes: number;
  ms: number;
}
export const BUDGET: Budget = { files: 5000, bytes: 128 * 1024 * 1024, ms: 2000 };

/** The most entries of folders gone through for each file that may be read. */
const ENTRIES_PER_FILE = 10;
const READ_AT_ONCE = 16;

/** Read as well, though nothing is written there: a class list in one of these may be what the page shows. */
const ALSO_READ = new Set('md svg pug jade haml slim py rb go rs java kt cs ex exs elm clj cljs'.split(' '));

/** Whether a path, relative to the folder searched, is a file that can hold a class list. */
export const isSearched = (rel: string): boolean =>
  isCodePath(rel) && (isSourceName(rel) || ALSO_READ.has(path.posix.extname(rel).slice(1).toLowerCase()));

/** Whether a folder is one whose code is looked at: not packages, builds or a hidden one. */
const isEntered = (rel: string): boolean => isCodePath(`${rel}/x.js`);

/** A file to read: `rel` within `base`, which is the project or a folder outside it. */
export interface SourceFile {
  base: string;
  rel: string;
}

/** A folder being listed, and what of it looks made by a build. */
interface Tree {
  base: string;
  generated: GeneratedCheck;
}

/** The files of some folders that can hold a class list, and what stood in the way of listing them all. */
export class SourceWalk {
  readonly files: SourceFile[] = [];
  /** What looks made by a build, and so was left out: folders, and files in none of those. Nobody writes there. */
  readonly built: SourceFile[] = [];
  incomplete: SearchOutcome['incomplete'] = null;
  private entries = 0;
  private readonly until: number;

  constructor(
    private readonly budget: Budget,
    private readonly now: () => number = Date.now,
  ) {
    this.until = now() + budget.ms;
  }

  /** Whether the search may go on; once it may not, something may have been missed. */
  goesOn(): boolean {
    if (this.now() > this.until) this.missed('tooMuch');
    return this.incomplete !== 'tooMuch';
  }

  /** Something wasn't looked at. The first reason is kept, but for running out, which is what ends a search. */
  missed(why: NonNullable<SearchOutcome['incomplete']>): void {
    if (why === 'tooMuch' || !this.incomplete) this.incomplete = why;
  }

  /** List a folder's files, but for what looks made by a build. */
  async list(base: string): Promise<void> {
    const generated = await generatedCheck(base);
    await this.listIn({ base, generated }, '');
    // What a build makes may be among them, taken for source.
    if (!generated.isWhole()) this.missed('tooMuch');
  }

  private async listIn(tree: Tree, dir: string): Promise<void> {
    if (!this.goesOn()) return;
    const entries = await fs.readdir(path.join(tree.base, dir), { withFileTypes: true }).catch(() => null);
    if (!entries) return this.missed('unread');
    const names = new Set(entries.map((e) => e.name));
    for (const entry of entries) {
      if (++this.entries > this.budget.files * ENTRIES_PER_FILE) this.missed('tooMuch');
      if (!this.goesOn()) return;
      await this.visit(tree, dir ? `${dir}/${entry.name}` : entry.name, entry, names);
    }
  }

  private async visit(tree: Tree, rel: string, entry: Dirent, beside: Set<string>): Promise<void> {
    if (entry.isSymbolicLink()) await this.lookAtLink(tree.base, rel);
    else if (entry.isDirectory()) await this.visitFolder(tree, rel);
    else if (entry.isFile() && isSearched(rel)) {
      if (tree.generated.file(rel, beside)) this.built.push({ base: tree.base, rel });
      else this.add({ base: tree.base, rel });
    }
  }

  private async visitFolder(tree: Tree, rel: string): Promise<void> {
    // Packages are not looked in either, and git ignores those too: they are no build of this project's.
    if (isBuildFolder(rel) || (isEntered(rel) && tree.generated.folder(rel))) this.built.push({ base: tree.base, rel });
    else if (isEntered(rel)) await this.listIn(tree, rel);
  }

  private add(file: SourceFile): void {
    if (this.files.length >= this.budget.files) this.missed('tooMuch');
    else this.files.push(file);
  }

  /** No link is followed. One to somewhere that is searched anyway hides nothing; any other may. */
  private async lookAtLink(base: string, rel: string): Promise<void> {
    if (!isEntered(rel)) return;
    const target = await fs.realpath(path.join(base, rel)).catch(() => null);
    const stat = target && (await fs.stat(target).catch(() => null));
    if (!target || !stat || (!stat.isDirectory() && !isSearched(rel))) return;
    const within = path
      .relative(await fs.realpath(base), target)
      .split(path.sep)
      .join('/');
    const outside = within.startsWith('../') || within === '..' || path.isAbsolute(within);
    const searched = !outside && (stat.isDirectory() ? within === '' || isEntered(within) : isSearched(within));
    const built = !outside && buildFolderOf(`${within}/x`) !== null;
    if (!searched && !built) this.missed('link');
  }
}

/** Read the files listed, a few at a time, and give each one's bytes to `use`. Stops at the budget's end. */
export async function readAll(
  walk: SourceWalk,
  budget: Budget,
  use: (file: SourceFile, bytes: Buffer) => void,
): Promise<void> {
  let left = budget.bytes;
  const read = async (file: SourceFile) => {
    const at = path.join(file.base, file.rel);
    const size = (await fs.stat(at)).size;
    left -= size;
    if (left < 0) return walk.missed('tooMuch');
    use(file, await fs.readFile(at));
  };
  for (let i = 0; i < walk.files.length && walk.goesOn(); i += READ_AT_ONCE) {
    await Promise.all(walk.files.slice(i, i + READ_AT_ONCE).map((f) => read(f).catch(() => walk.missed('unread'))));
  }
}

/** A file that has one of the classes, as it was read. */
export interface ReadFile extends SourceFile {
  bytes: Buffer;
}

/** What the plan needs to know of the one place found. */
async function lookAt(root: string, { file, lists, candidate }: Found<ReadFile>, from: string[]): Promise<SolePlace> {
  const { start, classes, tag } = candidate;
  const inside = file.base === root;
  const at = classes?.find((c) => from.includes(c.name))?.offset ?? start;
  const source = inside ? await readSourceFile(root, file.rel) : null;
  const own = builtProjectFolder(root);
  const hash = hashOf(file.bytes);
  return {
    file: inside ? file.rel : null,
    hash,
    line: lineOf(lists.text, at),
    // None is chosen where a condition gives the class.
    kind: candidate.kind as SolePlace['kind'],
    classes,
    tag,
    commented: isCommented(lists.text, start),
    generated: own && `the project folder is named ${own}`,
    unwritable: source && ('refused' in source ? source.refused : source.hash === hash ? null : 'changed'),
  };
}

/** The project's code, and that of the folders outside it that its pages are made from too. */
export async function listSource(root: string, budget: Budget, now?: () => number): Promise<SourceWalk> {
  const walk = new SourceWalk(budget, now);
  const outside = await outsideCode(root);
  // There may be more of them than are told.
  if (outside.length >= MAX_OUTSIDE) walk.missed('tooMuch');
  for (const base of [root, ...outside]) await walk.list(base);
  return walk;
}

/**
 * What holds a search to its time within a file. A larger file than `most` with one of the classes isn't read
 * through, and counts as unread; one that goes past the meter's time ends the search.
 */
export interface FileLimits {
  most: number;
  meter: Meter;
}

/** For a click: a file is read however large a person's may be, within the time the whole search has. */
const clickLimits = (budget: Budget): FileLimits => ({ most: MOST_READ, meter: new Meter(budget.ms) });
const MOST_READ = 8 * 1024 * 1024;

/** Every place in the project's source that may give an element its classes, and why some may have been missed. */
export async function placesIn(
  root: string,
  wanted: Wanted,
  budget: Budget = BUDGET,
  now?: () => number,
  limits: FileLimits = clickLimits(budget),
): Promise<{ found: Found<ReadFile>[]; incomplete: SearchOutcome['incomplete'] }> {
  const walk = await listSource(root, budget, now);
  const found: Found<ReadFile>[] = [];
  /** The text of a file that is to be looked through; null for one that isn't, which has been said. */
  const textOf = (bytes: Buffer): string | null => {
    if (bytes.length > limits.most) walk.missed('unread');
    // The time is looked at between the files of a batch too.
    if (bytes.length > limits.most || !walk.goesOn()) return null;
    const text = decodeUtf8(bytes);
    if (text === null) walk.missed('unread');
    return text;
  };
  await readAll(walk, budget, (file, bytes) => {
    if (!wanted.from.some((name) => bytes.includes(name))) return;
    const text = textOf(bytes);
    if (text === null) return;
    const read = { ...file, bytes };
    limits.meter.start();
    const places = attempt(() => {
      const lists = new SourceLists(text, limits.meter.step);
      return lists.candidates(wanted).map((candidate) => ({ file: read, lists, candidate }));
    });
    if (!places.read) return walk.missed('tooMuch');
    for (const place of places.value) found.push(place);
  });
  return { found, incomplete: walk.incomplete };
}

/** Look for the one place in the project's source that gives an element its classes. */
export async function searchSource(
  root: string,
  wanted: Wanted,
  budget: Budget = BUDGET,
  now?: () => number,
): Promise<SearchOutcome> {
  const limits = clickLimits(budget);
  const { found, incomplete } = await placesIn(root, wanted, budget, now, limits);
  limits.meter.start();
  const chosen = attempt(() => choose(found, wanted, ({ base, rel }, file) => base === root && rel === file));
  // Too many places to tell apart in the time: nothing is certain.
  if (!chosen.read) return { count: found.length, conditional: false, incomplete: 'tooMuch', sole: null };
  const { sole, ...choice } = chosen.value;
  return { ...choice, incomplete, sole: sole && (await lookAt(root, sole, wanted.from)) };
}
