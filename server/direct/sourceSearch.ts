// Looking through a project's source for the places that hold exactly an element's classes (SPEC.md section 6b). Files are
// read as text, within a budget; whatever may have been missed is said, since one place found is only certain when
// everything was looked at. Reads only.

import type { Dirent } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ClassSwap } from '../../src/shared/directSwap.ts';
import { isCodePath } from '../codeWatch.ts';
import { findGenerated, whyGenerated } from '../detect/generated.ts';
import { MAX_OUTSIDE, outsideCode } from '../detect/outsideCode.ts';
import { hashOf, isSourceName, readSourceFile } from '../sourceFile.ts';
import { decodeUtf8 } from '../utf8.ts';
import { type ClassLiteral, classLiterals, lineOf, placeOf, sameClasses, stringsOf } from './classLiterals.ts';
import type { SearchOutcome, SolePlace } from './swapPlan.ts';

/** What one search may use. Past any of them it stops, and is certain of nothing. */
export interface Budget {
  files: number;
  bytes: number;
  ms: number;
}
export const BUDGET: Budget = { files: 5000, bytes: 64 * 1024 * 1024, ms: 2000 };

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
export interface Candidate {
  base: string;
  rel: string;
}

/** The files of some folders that can hold a class list, and what stood in the way of listing them all. */
export class SourceWalk {
  readonly files: Candidate[] = [];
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

  async list(base: string, dir = ''): Promise<void> {
    if (!this.goesOn()) return;
    const entries = await fs.readdir(path.join(base, dir), { withFileTypes: true }).catch(() => null);
    if (!entries) return this.missed('unread');
    for (const entry of entries) {
      if (++this.entries > this.budget.files * ENTRIES_PER_FILE) this.missed('tooMuch');
      if (!this.goesOn()) return;
      await this.visit(base, dir ? `${dir}/${entry.name}` : entry.name, entry);
    }
  }

  private async visit(base: string, rel: string, entry: Dirent): Promise<void> {
    if (entry.isSymbolicLink()) await this.lookAtLink(base, rel);
    else if (entry.isDirectory() && isEntered(rel)) await this.list(base, rel);
    else if (entry.isFile() && isSearched(rel)) this.add({ base, rel });
  }

  private add(file: Candidate): void {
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
    if (!searched) this.missed('link');
  }
}

/** Read the files listed, a few at a time, and give each one's bytes to `use`. Stops at the budget's end. */
export async function readAll(
  walk: SourceWalk,
  budget: Budget,
  use: (file: Candidate, bytes: Buffer) => void,
): Promise<void> {
  let left = budget.bytes;
  const read = async (file: Candidate) => {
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

/** One place with the classes: an attribute's whole value, or some other string. */
interface Match {
  file: Candidate;
  text: string;
  bytes: Buffer;
  start: number;
  literal: ClassLiteral | null;
}

/** The places in one file. */
function matchesIn(file: Candidate, bytes: Buffer, text: string, classes: string[], from: string): Match[] {
  const starts = stringsOf(text, classes, from);
  if (!starts.length) return [];
  const literals = new Map(
    classLiterals(text)
      .filter((l) =>
        sameClasses(
          l.classes.map((c) => c.name),
          classes,
        ),
      )
      .map((l) => [l.start, l]),
  );
  const all = new Set([...starts, ...literals.keys()]);
  return [...all].map((start) => ({ file, text, bytes, start, literal: literals.get(start) ?? null }));
}

/** What the plan needs to know of the one place found. */
async function lookAt(root: string, { file, text, bytes, start, literal }: Match, from: string): Promise<SolePlace> {
  const inside = file.base === root;
  const at = literal?.classes.find((c) => c.name === from)?.offset ?? start;
  const hash = hashOf(bytes);
  const source = inside ? await readSourceFile(root, file.rel) : null;
  const generated = inside ? await findGenerated(root, [file.rel]) : null;
  const own = generated?.projectFolder;
  return {
    file: inside ? file.rel : null,
    hash,
    line: lineOf(text, at),
    classes: literal?.classes ?? null,
    ...(literal ? placeOf(text, literal) : { tag: null, commented: false }),
    generated: generated && (own ? `the project folder is named ${own}` : whyGenerated(generated, file.rel)),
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

/** Look for the places in the project's source that hold exactly these classes, one of which is the first swap's. */
export async function searchSource(
  root: string,
  classes: string[],
  [{ from }]: ClassSwap[],
  budget: Budget = BUDGET,
  now?: () => number,
): Promise<SearchOutcome> {
  const walk = await listSource(root, budget, now);
  const matches: Match[] = [];
  await readAll(walk, budget, (file, bytes) => {
    if (!bytes.includes(from)) return;
    const text = decodeUtf8(bytes);
    if (text === null) return walk.missed('unread');
    matches.push(...matchesIn(file, bytes, text, classes, from));
  });
  const sole = matches.length === 1 ? await lookAt(root, matches[0], from) : null;
  return { count: matches.length, incomplete: walk.incomplete, sole };
}
