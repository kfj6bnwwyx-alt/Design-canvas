import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isObject } from '../src/shared/guards.ts';
import { canReadBoardText, isNewerBoardText, lookAtBoardFile, type OutsideLook, restamped } from './boardOutside.ts';
import { boardSides, mergedFromMarkers, sideNames } from './boardSides.ts';
import { boardFileText, boardSays, parseStampNote, STAMP_FILE, stampOnLoad, stampText } from './boardStamp.ts';
import { watchFolder } from './folderWatch.ts';
import {
  canvasFile,
  isFileError,
  keepLocalFilesOutOfGit,
  readOwnFile,
  removeOwnFile,
  setAsideOwnFile,
  writeOwnFile,
} from './ownFile.ts';

/** Raised at load for a file that parses but isn't a board this canvas reads (a newer version, a wrong shape). */
class UnreadableBoard extends Error {
  constructor(readonly newer: boolean) {
    super();
  }
}

/** How long after reading text that isn't a board it is read again: another program may be part way through writing it. */
const READ_AGAIN = 250;

/** Stands for a file too large to read, which is kept like any other it can't read. */
const UNREADABLE_TEXT = '\0';

/** What the canvas tells the tabs about a board file it can't read (`BoardFile.onSaid`). */
export type BoardSaying =
  /** A save kept the unreadable file aside first: `kept` is its name in the project, inside `.canvas/`. */
  | { kind: 'kept'; kept: string; newer?: true }
  /**
   * The file on disk changed to text that can't be read; the next save keeps it aside. `mergeable`: it is a merge left
   * with conflict markers whose two sides are both boards, which `BoardFile.mergeSides` can put together.
   */
  | { kind: 'unreadable'; mergeable: boolean; sides?: [string, string]; newer?: true }
  /** A file said to be unreadable can be read again: mended, or put back as it was. */
  | { kind: 'readable' };

/**
 * The saved board, in `.canvas/board.json` in the project. The server only
 * stores it; the shell validates what it reads back (`parseBoard`), as it does
 * for anything from `.canvas/`.
 */
export class BoardFile {
  private board: unknown = null;
  /** Something the person should know, such as a saved board that couldn't be read. */
  notice: string | null = null;
  private writing: Promise<void> = Promise.resolve();
  /** The file's text as last written or read here, to tell what someone else wrote (`watch`). */
  private lastText: string | null = null;
  /** Counts each write's start and end, so a look at the file can tell a write came in while it read. */
  private writes = 0;
  /** What the file will say once what's queued is written (`boardSays`): a save that changes nothing isn't written. */
  private wanted: string | null = null;

  /** Who hears of a file that can't be read (`onSaid`). */
  private said: ((saying: BoardSaying) => void) | null = null;
  /** The unreadable text already said so about, so a burst of writes to it is said once. */
  private saidAbout: string | null = null;

  constructor(private readonly root: string) {}

  async load(): Promise<void> {
    try {
      const text = await readOwnFile(this.root, this.file());
      if (text !== null && !canReadBoardText(text)) throw new UnreadableBoard(isNewerBoardText(text));
      this.board = text === null ? null : await this.stampedOnLoad(text);
      this.lastText = text;
      this.wanted = saysOf(this.board);
    } catch (err) {
      if (isFileError(err)) throw err;
      this.board = null;
      const kept = await this.keepUnreadable();
      this.notice =
        err instanceof UnreadableBoard && err.newer
          ? `The saved board is from a newer version of the canvas, so this is a new one. Update the canvas, stop it, rename ${kept} to board.json and start it again.`
          : `The saved board couldn't be read, so this is a new one. The old file is ${kept}.`;
    }
  }

  /** Hear of a file that can't be read, found while running (`BoardSaying`). One listener: the canvas's events. */
  onSaid(listener: (saying: BoardSaying) => void): void {
    this.said = listener;
  }

  /** Move the file out of the way, keeping what it holds (a newer canvas's board, a merge in progress), and keep it out of git. */
  private async keepUnreadable(): Promise<string> {
    const kept = await setAsideOwnFile(this.root, this.file());
    await keepLocalFilesOutOfGit(this.root).catch(() => {});
    return kept;
  }

  /**
   * Before the file is replaced or removed: if it holds text this canvas can't read as a board that it didn't write
   * (merge markers left by a pull, half a file, a newer canvas's board), keep it first. What it wrote or read itself, and
   * a board someone else wrote that it can read, are not kept: the next save replaces those by design. A file taken
   * away as it was being kept is looked at once more.
   */
  private async keepIfUnreadable(again = true): Promise<void> {
    const text = await readOwnFile(this.root, this.file()).catch((err: unknown) => {
      if (isFileError(err)) throw err;
      return UNREADABLE_TEXT;
    });
    if (text === null || text === this.lastText || canReadBoardText(text)) return;
    let kept: string;
    try {
      kept = await this.keepUnreadable();
    } catch (err) {
      if (!again || (err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      return this.keepIfUnreadable(false);
    }
    this.saidAbout = null;
    this.said?.({ kind: 'kept', kept, ...newerMark(text) });
  }

  /** The board as read, with the stamp it holds in memory: the sidecar's, or a new one if the file isn't as it was left. */
  private async stampedOnLoad(text: string): Promise<unknown> {
    const board: unknown = JSON.parse(text);
    if (!isObject(board)) return board;
    const note = parseStampNote(await readOwnFile(this.root, this.stampFile()).catch(() => null));
    return { ...board, savedAt: stampOnLoad(text, board, note, Date.now()) };
  }

  get(): unknown {
    return this.board;
  }

  /**
   * Keep `board`, once it's on disk, and return its stamp. The server's clock is the only one that stamps a
   * board (milliseconds since the epoch, so no time zones), and each stamp is later than the one before. A board that
   * says what the file already says keeps the stamp it has and writes nothing: the stamp is only in memory and the
   * sidecar, so the shared file changes only when the board does.
   */
  async set(board: object): Promise<number> {
    const previous = (this.board as { savedAt?: unknown } | null)?.savedAt;
    if (typeof previous === 'number' && boardSays(board) === this.wanted) return previous;
    const savedAt = Math.max(Date.now(), typeof previous === 'number' ? previous + 1 : 0);
    const stamped = { ...board, savedAt };
    this.board = stamped;
    this.wanted = boardSays(board);
    // A write that failed left the file as it was: the same board sent again is written, not taken as saved.
    await this.queue(stamped).catch((err: unknown) => {
      this.wanted = null;
      throw err;
    });
    return savedAt;
  }

  /**
   * Change the saved board in place, at once, keeping its stamp: not a save of anyone's, but a fact every tab will also
   * apply (a document's file renamed), so a change a tab holds on top of the last save still wins when it's sent.
   */
  amend(change: (board: unknown) => unknown): Promise<void> {
    if (this.board === null) return Promise.resolve();
    const next = change(this.board);
    if (next === this.board || !next || typeof next !== 'object') return Promise.resolve();
    this.board = next;
    this.wanted = boardSays(next);
    return this.queue(next);
  }

  /**
   * Put together the two sides of a file a `git merge` left with conflict markers, when both are boards: from the board
   * git says they started from, else the last board this canvas had. The marked file is kept aside first, as for any
   * save; the merged board is written in its place with a new stamp, which is returned. Null when the file isn't like
   * that any more, or the two sides can't be put together. Where both changed the same thing, the first side's stays.
   */
  async mergeSides(): Promise<number | null> {
    await this.writing;
    const text = await readOwnFile(this.root, this.file());
    const merged = text === null || text === this.lastText ? null : mergedFromMarkers(text, this.board);
    if (!merged) return null;
    // Written even if it says what the last board did: the file holds the markers.
    this.wanted = null;
    return this.set(merged);
  }

  /**
   * Hear the file changed by anything but this (a git pull, an editor), once for a burst of writes, and take the board it
   * now holds with a new stamp, so a tab that built on the old one is held back at its next save. What this writes
   * itself isn't heard. Text that can't be read is read once more after `again` before anything is made of it. Returns
   * a function that stops listening.
   */
  watch(
    onChanged: (savedAt: number) => void,
    wait?: number,
    again: () => Promise<unknown> = () => delay(READ_AGAIN),
  ): () => void {
    let looking: Promise<void> = Promise.resolve();
    let stopped = false;
    const look = async () => {
      let seen = await this.lookAtFile();
      if (seen?.found.kind === 'unreadable') {
        await again();
        seen = await this.lookAtFile();
      }
      if (stopped || !seen) return;
      const { text, found } = seen;
      if (found.kind === 'gone') this.forgetFile();
      this.sayWhetherReadable(found.kind, text);
      if (found.kind !== 'changed' || text === null) return;
      const previous = (this.board as { savedAt?: unknown } | null)?.savedAt;
      const board = restamped(found.board, previous, Date.now());
      this.lastText = text;
      this.wanted = boardSays(board);
      this.board = board;
      this.keepStamp(board, text);
      onChanged(board.savedAt as number);
    };
    const stop = watchFolder(
      path.dirname(this.file()),
      () => {
        looking = looking.then(look).catch(() => {});
      },
      wait,
    );
    return () => {
      stopped = true;
      stop();
    };
  }

  /**
   * The file as it is now, once what's queued is written. Null when a write of this canvas's came in while it was read:
   * it may have been read before or after, and its own writes aren't news.
   */
  private async lookAtFile(): Promise<{ text: string | null; found: OutsideLook } | null> {
    await this.writing;
    const writes = this.writes;
    const text = await readOwnFile(this.root, this.file());
    return writes === this.writes ? { text, found: lookAtBoardFile(this.lastText, text) } : null;
  }

  /** Say that the file looked at can't be read, once for each text, and that it reads again once it does. */
  private sayWhetherReadable(found: OutsideLook['kind'], text: string | null): void {
    if (text === null || text === this.saidAbout) return;
    if (found === 'unreadable') {
      this.saidAbout = text;
      this.said?.(unreadable(text));
    } else if (this.saidAbout !== null) {
      this.saidAbout = null;
      this.said?.({ kind: 'readable' });
    }
  }

  clear(): Promise<void> {
    this.board = null;
    this.wanted = null;
    return this.queue(null);
  }

  /** The file was taken away by something else: the next save writes it again, whatever it says. */
  private forgetFile(): void {
    this.lastText = null;
    this.wanted = null;
  }

  /** Writes run in order, each replacing the file whole. */
  private queue(board: object | null): Promise<void> {
    const done = this.writing.then(() => this.write(board));
    this.writing = done.catch(() => {});
    return done;
  }

  private async write(board: object | null): Promise<void> {
    this.writes++;
    try {
      await this.keepIfUnreadable();
      if (board) {
        const text = boardFileText(board);
        await writeOwnFile(this.root, this.file(), text);
        this.lastText = text;
        await this.writeStamp(board, text);
      } else {
        await removeOwnFile(this.root, this.file());
        await removeOwnFile(this.root, this.stampFile());
        this.lastText = null;
      }
    } finally {
      this.writes++;
    }
  }

  /** Remember the stamp given to this text, for a restart. Never fails a save: without it a restart takes a new stamp. */
  private async writeStamp(board: object, text: string): Promise<void> {
    const savedAt = (board as { savedAt?: unknown }).savedAt;
    if (typeof savedAt !== 'number') return;
    await keepLocalFilesOutOfGit(this.root)
      .then(() => writeOwnFile(this.root, this.stampFile(), stampText(savedAt, text)))
      .catch(() => {});
  }

  /** A board that came from outside has its new stamp kept as a save's would be, after what's queued. */
  private keepStamp(board: object, text: string): void {
    this.writing = this.writing.then(() => this.writeStamp(board, text));
  }

  private stampFile(): string {
    return canvasFile(this.root, STAMP_FILE);
  }

  private file(): string {
    return canvasFile(this.root, 'board.json');
  }
}

/** What to tell of text that can't be read: whether it is a merge to put together, and what its sides are called. */
function unreadable(text: string): BoardSaying {
  const mergeable = boardSides(text) !== null;
  return mergeable
    ? { kind: 'unreadable', mergeable, sides: sideNames(text) }
    : { kind: 'unreadable', mergeable, ...newerMark(text) };
}

const newerMark = (text: string): { newer?: true } => (isNewerBoardText(text) ? { newer: true } : {});

/** What a board read from the file says, or nothing for no board or one that isn't an object. */
const saysOf = (board: unknown): string | null => (board && typeof board === 'object' ? boardSays(board) : null);
