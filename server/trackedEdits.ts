import { canvasFile, isFileError, readOwnFile, removeOwnFile, setAsideOwnFile, writeOwnFile } from './ownFile.ts';

/** The most one save of the edits may be, in bytes of JSON. */
export const MAX_TRACKED = 2_000_000;

/**
 * The edits made on the canvas, sent or not, in `.canvas/tracked-edits.json`: the canvas's side of each one (the
 * changes, the values they went between, their group and choice), so they are the same in every browser and shared
 * through git like the board. The server only stores them; the shell validates what it reads back
 * (`parseSavedEdits`), as it does for anything from `.canvas/`. What Claude is given to apply is `edits.json`.
 */
export class TrackedEditsFile {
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

  /** Keep `saved`, once it's on disk. With no edits in it there is no file, so a canvas only opened leaves none. */
  set(saved: object): Promise<void> {
    const kept = hasEdits(saved) ? saved : null;
    this.saved = kept;
    return this.queue(kept);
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
    if (saved) await writeOwnFile(this.root, this.file(), `${JSON.stringify(saved, null, 2)}\n`);
    else await removeOwnFile(this.root, this.file());
  }

  private file(): string {
    return canvasFile(this.root, 'tracked-edits.json');
  }
}

function hasEdits(saved: object): boolean {
  const { edits } = saved as { edits?: unknown };
  return Array.isArray(edits) && edits.length > 0;
}
