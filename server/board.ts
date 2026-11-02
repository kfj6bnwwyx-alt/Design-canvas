import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * The saved board, in `.canvas/board.json` in the project. The server only
 * stores it; the shell validates what it reads back (`parseBoard`), as it does
 * for anything from `.canvas/`.
 */
export class BoardFile {
  private board: unknown = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly root: string) {}

  async load(): Promise<void> {
    this.board = await fs
      .readFile(this.file(), 'utf8')
      .then((text) => JSON.parse(text) as unknown)
      .catch(() => null);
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
    const file = this.file();
    if (!board) {
      await fs.rm(file, { force: true });
      return;
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, `${JSON.stringify(board, null, 2)}\n`);
    await fs.rename(tmp, file);
  }

  private file(): string {
    return path.join(this.root, '.canvas', 'board.json');
  }
}
