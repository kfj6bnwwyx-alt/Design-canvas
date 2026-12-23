import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DOC_FOLDER,
  type DocInfo,
  type DocStamp,
  docFile,
  docInfo,
  docSlug,
  docStampsChanged,
  docText,
  isDocSlug,
  MAX_DOC,
  MAX_DOC_TITLE,
  MAX_DOCS,
  numberedSlug,
  parseDoc,
  slugFitsTitle,
} from '../src/shared/docs.ts';
import { isObject } from '../src/shared/guards.ts';
import { RenameFinder } from './docRenames.ts';
import { watchFolder } from './folderWatch.ts';
import { BadRequest } from './http.ts';
import { listOwnFolder, readOwnBytes, renameOwnFile, writeOwnFile } from './ownFile.ts';
import { decodeUtf8 } from './utf8.ts';

const UNTITLED = 'Untitled';
/** A character of text can take up to four bytes on disk. */
const MAX_DOC_BYTES = MAX_DOC * 4;
const SUFFIX = /\.md$/;

/** A title on one line, at most as long as one may be. */
const cleanTitle = (title: string | undefined) => {
  const flat = (title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DOC_TITLE);
  return flat || UNTITLED;
};

/** What a copy is called: `<title> (copy)`, then `<title> (copy) 2`, the title cut where the whole would be too long. */
const copyTitle = (title: string, n: number) => {
  const end = n === 1 ? ' (copy)' : ` (copy) ${n}`;
  return `${title.slice(0, MAX_DOC_TITLE - end.length).trimEnd()}${end}`;
};

export interface DocFilesOptions {
  /** The documents with a card on the saved board: listed first when there are too many, and never a rename's new name. */
  cards?: () => Set<string>;
  /**
   * A document's file is about to move from one name to another: the saved board's cards should follow now, before
   * it does, so what a card says about it (*Hide from AI*) holds under both names. Called back the other way if the
   * move fails. Its synchronous part runs before anything else can read the folder.
   */
  renaming?: (from: string, to: string) => unknown;
  /** Something the person running the canvas should know, such as a folder holding more documents than are listed. */
  warn?: (message: string) => void;
}

/**
 * The project's documents, as Markdown files in `.canvas/docs/`, so they're shared through git like the board. The
 * board only places a card for one; removing the card leaves the file, so there's no delete here.
 */
export class DocFiles {
  /** Writes run one at a time, so two new documents with the same title get different names. */
  private writing: Promise<unknown> = Promise.resolve();
  /** What was last said to `onChange`, so the same list isn't said twice: a write is heard by the watcher too. */
  private said: DocStamp[] | null = null;
  private announcing: Promise<void> = Promise.resolve();
  /** A file being moved: reads begun while it is wait for it, and it waits for reads begun before it. */
  private moving: Promise<unknown> = Promise.resolve();
  private reading = new Set<Promise<unknown>>();
  /** How many documents the folder held when the person was last told it holds too many. */
  private warnedAt = 0;
  /** How many documents the last listing left out for being past `MAX_DOCS`, which the shell says in the outline. */
  private left = 0;
  private saidLeft = 0;
  /** Renames made through the canvas, whose cards already moved: the folder's change that shows them says nothing more. */
  private ownMoves = new Set<string>();
  private finder = new RenameFinder();
  private digests = new Map<string, { updatedAt: string; hash: string }>();

  constructor(
    private readonly root: string,
    /** Every document's name and when it last changed, after any of them changes, by whoever changed it. */
    private readonly onChange: (docs: DocStamp[], omitted: number) => void = () => {},
    private readonly options: DocFilesOptions = {},
  ) {}

  /** How many documents were left out of the last listing: more files than the canvas lists. */
  get omitted(): number {
    return this.left;
  }

  private folder() {
    return path.dirname(this.file('x'));
  }

  private file(slug: string) {
    return path.join(this.root, docFile(slug));
  }

  /** The document, or null if there's none by that name. A file too large, or that can't be read, throws. */
  read(slug: string): Promise<DocInfo | null> {
    return this.track(() => this.readNow(slug));
  }

  private async readNow(slug: string): Promise<DocInfo | null> {
    if (!isDocSlug(slug)) return null;
    const file = this.file(slug);
    const bytes = await readOwnBytes(this.root, file, MAX_DOC_BYTES);
    if (bytes === null) return null;
    const text = decodeUtf8(bytes);
    if (text === null) throw new BadRequest(`${docFile(slug)} isn't UTF-8 text, so it wasn't read.`, 422);
    const stat = await fs.lstat(file).catch(() => null);
    if (text.length > MAX_DOC) throw new BadRequest(`${docFile(slug)} is too large to read.`, 413);
    return docInfo(slug, text, (stat?.mtime ?? new Date()).toISOString());
  }

  /** Every document that can be read, by title. One that can't, for whatever reason, is left out rather than failing the rest. */
  list(): Promise<DocInfo[]> {
    return this.track(async () => {
      const slugs = await this.slugs();
      const docs = await Promise.all(slugs.map((slug) => this.readNow(slug).catch(() => null)));
      return docs
        .filter((doc) => doc !== null)
        .sort((a, b) => a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug));
    });
  }

  /** Create the document, or replace what it says. Claude's `write_doc` creates this way. */
  write(slug: string, text: string): Promise<DocInfo> {
    const bad = refusal(slug, text);
    return bad ? Promise.reject(bad) : this.queue(() => this.save(slug, text));
  }

  /**
   * Replace what a document says, only if it's there. The board writes this way: a tab that missed a rename made in
   * another would otherwise make the old file again under its old name.
   */
  replace(slug: string, text: string): Promise<DocInfo> {
    const bad = refusal(slug, text);
    if (bad) return Promise.reject(bad);
    return this.queue(async () => {
      if (!(await this.isFile(slug)))
        throw new BadRequest(`There's no document called ${slug}: it was renamed or removed.`, 404);
      return this.save(slug, text);
    });
  }

  /**
   * A new document under a name no file and no card on the saved board has, made from `title`: with only that title,
   * or holding `text` whole. With `replaces`, the text is typing whose file went elsewhere: if that file really is gone,
   * its cards on the saved board move to the new document, as a rename's do. Refused once the folder holds `MAX_DOCS`.
   */
  create(title?: string, text?: string, replaces?: string): Promise<DocInfo> {
    if (text !== undefined && text.length > MAX_DOC)
      return Promise.reject(new BadRequest('That document is too large to save.', 413));
    return this.queue(async () => {
      const taken = await this.taken();
      if ([...taken].filter(isDocSlug).length >= MAX_DOCS) throw tooManyToMake();
      const base = cleanTitle(title);
      const slug = docSlug(base) ?? (docSlug(UNTITLED) as string);
      for (const card of this.options.cards?.() ?? []) taken.add(card);
      let n = 1;
      while (taken.has(numberedSlug(slug, n))) n++;
      const name = numberedSlug(slug, n);
      const empty = docText({ title: n === 1 ? base : `${base} ${n}`, about: [], other: [], body: '' });
      const write = () => this.save(name, text ?? empty);
      // Typing saved anew for a file gone elsewhere: its cards move first, so a hidden one hides it from the start.
      if (isDocSlug(replaces) && replaces !== name && !(await this.isFile(replaces)))
        return this.cardsFirst(replaces, name, write);
      return write();
    });
  }

  /**
   * A copy of a document in a file of its own: its whole text, under `<title> (copy)`, numbered as a new document is
   * when that name is taken. The file as it is at that moment, in one step with every other write. `named` hears the
   * copy's name before its file is there, so what must hold of it (*Hide from AI*) does from the start.
   */
  copy(slug: string, named: (copy: string) => void = () => {}): Promise<DocInfo> {
    return this.queue(async () => {
      const found = await this.readNow(slug);
      if (!found) throw new BadRequest(`There's no document called ${slug}.`, 404);
      const taken = await this.taken();
      if ([...taken].filter(isDocSlug).length >= MAX_DOCS) throw tooManyToMake();
      const { name, n } = await this.freeNumbered(docSlug(copyTitle(found.title, 1)) as string);
      const text = docText({ ...parseDoc(found.text), title: copyTitle(found.title, n) });
      if (text.length > MAX_DOC) throw new BadRequest('That document is too large to copy.', 413);
      named(name);
      return this.save(name, text);
    });
  }

  /**
   * Write a document after `check` passes on it as it is at that moment, in one step with every other write and rename:
   * nothing lands between the check and the write. `check` gives a reason to refuse, or null. Says whether it was made.
   */
  writeChecked(
    slug: string,
    text: string,
    check: (doc: DocInfo | null) => string | null,
  ): Promise<{ doc: DocInfo; created: boolean }> {
    const bad = refusal(slug, text);
    if (bad) return Promise.reject(bad);
    return this.queue(async () => {
      const before = await this.readNow(slug).catch(() => null);
      const why = check(before);
      if (why) throw new BadRequest(why, 409);
      return { doc: await this.save(slug, text), created: before === null };
    });
  }

  /**
   * Name a document's file after `title`, the next free `-2`, `-3`… when that's taken by a file or a card, and never
   * over another file. A name that already fits the title is kept. What the file says doesn't change, unless `text` is
   * given: the typing the title came with, written first in the same step, so a tab that goes as it renames loses neither.
   */
  rename(slug: string, title: string, text?: string): Promise<DocInfo> {
    const base = docSlug(cleanTitle(title));
    if (!isDocSlug(slug)) return Promise.reject(new BadRequest('That is not the name of a document.'));
    if (!base || !title.trim()) return Promise.reject(new BadRequest('That title has nothing in it to name a file.'));
    const bad = text === undefined ? null : refusal(slug, text);
    if (bad) return Promise.reject(bad);
    return this.queue(async () => {
      const found = await this.readNow(slug);
      if (!found) throw new BadRequest(`There's no document called ${slug}.`, 404);
      const doc = text === undefined || text === found.text ? found : await this.save(slug, text);
      if (slugFitsTitle(slug, title)) return doc;
      const name = await this.freeName(base);
      await this.move(slug, name);
      await this.announce();
      return (await this.readNow(name)) ?? docInfo(name, doc.text, doc.updatedAt);
    });
  }

  /**
   * Tell `onChange` what there is now, if that's not what it was last told. One at a time, so a list read earlier is
   * never said after one read later. Only names and times, from each file's stat: no document is read for it.
   */
  announce(): Promise<void> {
    const next = this.announcing.then(async () => {
      const stamps = await this.stamps();
      await this.followRename(stamps);
      if (!docStampsChanged(this.said, stamps) && this.saidLeft === this.left) return;
      this.said = stamps;
      this.saidLeft = this.left;
      this.onChange(stamps, this.left);
    });
    this.announcing = next.catch(() => {});
    return next;
  }

  /**
   * A file renamed on disk by hand moves its card, when it is certain it was a rename (`RenameFinder`: one file gone and
   * one new with the same content, close in time). A rename made through the canvas moved its cards already.
   */
  private async followRename(stamps: DocStamp[]) {
    const seen = await Promise.all(stamps.map((s) => this.digest(s)));
    const found = this.finder.look(
      seen.filter((s) => s !== null),
      Date.now(),
    );
    if (!found) return;
    const own = this.ownMoves.delete(`${found.from}\0${found.to}`);
    if (!own) await this.options.renaming?.(found.from, found.to);
  }

  /** What a document says, as a digest, read again only when its time has changed. Null if it can't be read. */
  private async digest({ slug, updatedAt }: DocStamp): Promise<{ slug: string; hash: string } | null> {
    const kept = this.digests.get(slug);
    if (kept?.updatedAt === updatedAt) return { slug, hash: kept.hash };
    const bytes = await readOwnBytes(this.root, this.file(slug), MAX_DOC_BYTES).catch(() => null);
    if (bytes === null) return null;
    const hash = createHash('sha256').update(bytes).digest('hex');
    this.digests.set(slug, { updatedAt, hash });
    return { slug, hash };
  }

  /** Hear files changed in the folder by anything else: an editor, git. Returns a function that stops listening. */
  watch(wait?: number): () => void {
    return watchFolder(this.folder(), () => this.announce().catch(() => {}), wait);
  }

  private async stamps(): Promise<DocStamp[]> {
    const slugs = (await this.slugs()).sort();
    const stamps = await Promise.all(
      slugs.map(async (slug) => {
        const stat = await fs.lstat(this.file(slug)).catch(() => null);
        return stat?.isFile() ? { slug, updatedAt: stat.mtime.toISOString() } : null;
      }),
    );
    return stamps.filter((s) => s !== null);
  }

  /** The names of the documents to list: all of them, or when there are too many, those with cards first. */
  private async slugs(): Promise<string[]> {
    const names = await listOwnFolder(this.root, this.folder());
    const all = names
      .filter((name) => SUFFIX.test(name))
      .map((name) => name.replace(SUFFIX, ''))
      .filter(isDocSlug)
      .sort();
    this.left = Math.max(0, all.length - MAX_DOCS);
    if (all.length <= MAX_DOCS) return all;
    this.tooMany(all.length);
    const cards = this.options.cards?.() ?? new Set<string>();
    return [...all.filter((s) => cards.has(s)), ...all.filter((s) => !cards.has(s))].slice(0, MAX_DOCS);
  }

  private tooMany(count: number) {
    if (count === this.warnedAt) return;
    this.warnedAt = count;
    const say = this.options.warn ?? ((message: string) => console.warn(message));
    say(
      `${DOC_FOLDER}/ holds ${count} documents, and the canvas lists only ${MAX_DOCS}: those with cards on the ` +
        'board first. A card for one of the rest says its file is missing.',
    );
  }

  private freeName(base: string): Promise<string> {
    return this.freeNumbered(base).then(({ name }) => name);
  }

  /** The first of `base`, `base-2`, `base-3`… that no file and no card on the saved board has, and its number. */
  private async freeNumbered(base: string): Promise<{ name: string; n: number }> {
    const taken = await this.taken();
    for (const slug of this.options.cards?.() ?? []) taken.add(slug);
    for (let n = 1; n < MAX_DOCS + 2; n++) {
      const name = numberedSlug(base, n);
      if (!taken.has(name)) return { name, n };
    }
    throw new BadRequest('Every name for that title is taken.', 409);
  }

  /**
   * Move a file to a free name. The cards follow first and the file after, reads begun before are waited for and reads
   * begun during wait for it: whatever a card hides is never readable under either name in between.
   */
  private move(from: string, to: string): Promise<void> {
    return this.cardsFirst(from, to, () =>
      renameOwnFile(this.root, this.file(from), this.file(to)).catch((err: NodeJS.ErrnoException) => {
        throw err.code === 'EEXIST' ? new BadRequest(`${docFile(to)} is there already.`, 409) : err;
      }),
    );
  }

  /**
   * Move the saved board's cards from `from` to `to`, then make the file `to` (`work`): reads begun before are waited
   * for, and reads begun meanwhile wait, so what the cards hide is never readable under either name in between. The
   * cards go back if the file isn't made.
   */
  private cardsFirst<T>(from: string, to: string, work: () => Promise<T>): Promise<T> {
    const before = [...this.reading];
    this.ownMoves.add(`${from}\0${to}`);
    const done = (async () => {
      await this.options.renaming?.(from, to);
      await Promise.all(before);
      try {
        return await work();
      } catch (err) {
        this.ownMoves.delete(`${from}\0${to}`);
        await this.options.renaming?.(to, from);
        throw err;
      }
    })();
    this.moving = done.catch(() => {});
    return done;
  }

  /** Reads wait for a file being moved, and are counted so a move waits for them. */
  private track<T>(work: () => Promise<T>): Promise<T> {
    const done = this.moving.then(work);
    const settled = done.catch(() => {});
    this.reading.add(settled);
    settled.then(() => this.reading.delete(settled));
    return done;
  }

  private async isFile(slug: string): Promise<boolean> {
    return (await fs.lstat(this.file(slug)).catch(() => null))?.isFile() ?? false;
  }

  /** The names in the folder, as slugs, lowercased. */
  private async taken(): Promise<Set<string>> {
    const names = await listOwnFolder(this.root, this.folder());
    return new Set(names.map((n) => n.toLowerCase().replace(SUFFIX, '')));
  }

  private queue<T>(work: () => Promise<T>): Promise<T> {
    const done = this.writing.then(work);
    this.writing = done.catch(() => {});
    return done;
  }

  private async save(slug: string, text: string): Promise<DocInfo> {
    const file = this.file(slug);
    await writeOwnFile(this.root, file, text);
    const stat = await fs.lstat(file).catch(() => null);
    const info = docInfo(slug, text, (stat?.mtime ?? new Date()).toISOString());
    // Telling the board is a courtesy: the file is written either way.
    await this.announce().catch(() => {});
    return info;
  }
}

const tooManyToMake = () =>
  new BadRequest(
    `${DOC_FOLDER}/ already holds ${MAX_DOCS} documents, as many as the canvas lists, so no new one was made. ` +
      'Write into one that is there, or remove some from the folder.',
    409,
  );

/** Why a write can't be made, or null. */
function refusal(slug: string, text: string): BadRequest | null {
  if (!isDocSlug(slug)) return new BadRequest(`"${slug}" can't name a document.`);
  if (text.length > MAX_DOC) return new BadRequest('That document is too large to save.', 413);
  return null;
}

const cardsOf = (board: unknown): unknown[] => (isObject(board) && Array.isArray(board.docs) ? board.docs : []);

type Card = Record<string, unknown> & { id: string; slug: string };
const isCard = (c: unknown): c is Card => isObject(c) && typeof c.id === 'string' && isDocSlug(c.slug);

/**
 * A board a tab sent, with every card already on the saved board keeping the name it has there. A card's name changes
 * only through the server: a rename, or typing saved anew (`create`), each of which moves the saved board's cards at
 * once. So a tab that missed one can't put a hidden card back on a name that's gone, or on a new file made under it;
 * `corrected` says which cards were kept, by id, for the tab to follow. A new card is taken as it is.
 */
export function keepSavedDocSlugs(
  saved: unknown,
  sent: object,
): { board: object; corrected: Record<string, string> | null } {
  const names = new Map(
    cardsOf(saved)
      .filter(isCard)
      .map((c) => [c.id, c.slug]),
  );
  const corrected: Record<string, string> = {};
  const cards = cardsOf(sent).map((c) => {
    const keep = isCard(c) ? names.get(c.id) : undefined;
    if (!isCard(c) || keep === undefined || keep === c.slug) return c;
    corrected[c.id] = keep;
    return { ...c, slug: keep };
  });
  if (!Object.keys(corrected).length) return { board: sent, corrected: null };
  return { board: { ...sent, docs: cards }, corrected };
}

/** How many document cards the saved board has, read as untrusted. */
export const docCardCount = (board: unknown): number => cardsOf(board).filter(isCard).length;

/** The documents the saved board has cards for, read as untrusted. */
export function docCardSlugs(board: unknown): Set<string> {
  const slugs = new Set<string>();
  for (const card of cardsOf(board)) if (isObject(card) && isDocSlug(card.slug)) slugs.add(card.slug);
  return slugs;
}

/** The saved board with every card for `from` showing `to`; the same board when none does. Anything else is kept. */
export function withDocCardsRenamed(board: unknown, from: string, to: string): unknown {
  const cards = cardsOf(board);
  if (!isObject(board) || !cards.some((c) => isObject(c) && c.slug === from)) return board;
  return { ...board, docs: cards.map((c) => (isObject(c) && c.slug === from ? { ...c, slug: to } : c)) };
}

/**
 * The documents whose cards on the saved board are marked *Hide from AI*. The board is the shell's to validate, so this
 * reads it as untrusted, and a document on it twice is hidden if either card says so, as the shell judges it too
 * (`parseBoard`, `boardNotes`). A rename moves the cards on the saved board before the file (`DocFiles.move`).
 */
export function docsHiddenFromAI(board: unknown): Set<string> {
  const cards = isObject(board) && Array.isArray(board.docs) ? board.docs : [];
  const hidden = new Set<string>();
  for (const card of cards) {
    if (isObject(card) && card.hiddenFromAI === true && isDocSlug(card.slug)) hidden.add(card.slug);
  }
  return hidden;
}
