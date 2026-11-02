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

  /** Keep `board`, once it's on disk. Writes run in order, each replacing the file whole. */
  set(board: object | null): Promise<void> {
    this.board = board;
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
