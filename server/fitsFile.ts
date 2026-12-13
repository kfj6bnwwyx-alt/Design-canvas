import {
  canvasFile,
  isFileError,
  keepLocalFilesOutOfGit,
  readOwnFile,
  removeOwnFile,
  setAsideOwnFile,
  writeOwnFile,
} from './ownFile.ts';

/**
 * What each screen's page measured, in `.canvas/fits.json`: the heights a screen with none of its own follows, so a new
 * browser doesn't start from nothing and a published board draws each screen as tall as it was on the canvas. Kept
 * apart from the board, since a measurement is no decision: it's no step of undo's and no save the board's tabs could
 * disagree about. The server only stores it; the shell and the publisher validate what they read (`parseSavedFits`).
 */
export class FitsFile {
  private saved: unknown = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly root: string) {}

  async load(): Promise<void> {
    try {
      const text = await readOwnFile(this.root, this.file());
      this.saved = text === null ? null : (JSON.parse(text) as unknown);
    } catch (err) {
      if (isFileError(err)) throw err;
      this.saved = null;
      await setAsideOwnFile(this.root, this.file());
    }
  }

  get(): unknown {
    return this.saved;
  }

  /** Keep `saved`, once it's on disk. */
  set(saved: object): Promise<void> {
    this.saved = saved;
    return this.queue(saved);
  }

  clear(): Promise<void> {
    this.saved = null;
    return this.queue(null);
  }

  /** Writes run in order, each replacing the file whole. */
  private queue(saved: object | null): Promise<void> {
    const done = this.writing.then(() => this.write(saved));
    this.writing = done.catch(() => {});
    return done;
  }

  private async write(saved: object | null): Promise<void> {
    if (saved) {
      await keepLocalFilesOutOfGit(this.root);
      await writeOwnFile(this.root, this.file(), `${JSON.stringify(saved, null, 2)}\n`);
    } else await removeOwnFile(this.root, this.file());
  }

  private file(): string {
    return canvasFile(this.root, 'fits.json');
  }
}
