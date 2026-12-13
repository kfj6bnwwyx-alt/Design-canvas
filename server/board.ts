import path from 'node:path';
import { lookAtBoardFile, restamped } from './boardOutside.ts';
import { watchFolder } from './folderWatch.ts';
import { canvasFile, isFileError, readOwnFile, removeOwnFile, setAsideOwnFile, writeOwnFile } from './ownFile.ts';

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

  constructor(private readonly root: string) {}

  async load(): Promise<void> {
    try {
      const text = await readOwnFile(this.root, this.file());
      this.board = text === null ? null : (JSON.parse(text) as unknown);
      this.lastText = text;
    } catch (err) {
      if (isFileError(err)) throw err;
      this.board = null;
      const kept = await setAsideOwnFile(this.root, this.file());
      this.notice = `The saved board couldn't be read, so this is a new one. The old file is ${kept}.`;
    }
  }

  get(): unknown {
    return this.board;
  }

  /**
   * Keep `board`, once it's on disk, and return its stamp. The server's clock is the only one that stamps a
   * board (milliseconds since the epoch, so no time zones), and each stamp is later than the one before.
   */
  async set(board: object): Promise<number> {
    const previous = (this.board as { savedAt?: unknown } | null)?.savedAt;
    const savedAt = Math.max(Date.now(), typeof previous === 'number' ? previous + 1 : 0);
    const stamped = { ...board, savedAt };
    this.board = stamped;
    await this.queue(stamped);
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
    return this.queue(next);
  }

  /**
   * Hear the file changed by anything but this (a git pull, an editor), once for a burst of writes, and take the board it
   * now holds with a new stamp, so a tab that built on the old one is held back at its next save. What this writes
   * itself isn't heard. Returns a function that stops listening.
   */
  watch(onChanged: (savedAt: number) => void, wait?: number): () => void {
    let looking: Promise<void> = Promise.resolve();
    let stopped = false;
    const look = async () => {
      await this.writing;
      const writes = this.writes;
      const text = await readOwnFile(this.root, this.file());
      // A write that came in while this read may have been read before or after: its own writes aren't news.
      if (stopped || writes !== this.writes) return;
      const found = lookAtBoardFile(this.lastText, text);
      if (found.kind === 'gone') this.lastText = null;
      if (found.kind !== 'changed') return;
      const previous = (this.board as { savedAt?: unknown } | null)?.savedAt;
      const board = restamped(found.board, previous, Date.now());
      this.lastText = text;
      this.board = board;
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

  clear(): Promise<void> {
    this.board = null;
    return this.queue(null);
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
      if (board) {
        const text = `${JSON.stringify(board, null, 2)}\n`;
        await writeOwnFile(this.root, this.file(), text);
        this.lastText = text;
      } else {
        await removeOwnFile(this.root, this.file());
        this.lastText = null;
      }
    } finally {
      this.writes++;
    }
  }

  private file(): string {
    return canvasFile(this.root, 'board.json');
  }
}
