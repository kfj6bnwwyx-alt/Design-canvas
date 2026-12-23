import { randomUUID } from 'node:crypto';
import { canvasFile, isFileError, readOwnFile, removeOwnFile, setAsideOwnFile, writeOwnFile } from './ownFile.ts';

/** The most one save of the edits may be, in bytes of JSON. */
export const MAX_TRACKED = 2_000_000;

/**
 * The edits made on the canvas, sent or not, in `.canvas/tracked-edits.json`: the canvas's side of each one (the
 * changes, the values they went between, their group and choice), so they are the same in every browser and shared
 * through git like the board. The server only stores them; the shell validates what it reads back
 * (`parseSavedEdits`), as it does for anything from `.canvas/`. What Claude is given to apply is `edits.json`.
 *
 * Each list kept has a revision, in memory only: a tab saves on the one it last had, and a save built on another is
 * held back (`isBehind`) for the tab to merge, so two browsers never save over each other's edits.
 */
export class TrackedEditsFile {
  private saved: unknown = null;
  private writing: Promise<void> = Promise.resolve();
  /** Names this run of the canvas in its revisions, so one from an earlier run never passes for one of this. */
  private readonly run = randomUUID().slice(0, 8);
  private revisions = 0;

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

  /** Which list this is: another for every list kept. */
  revision(): string {
    return `${this.run}-${this.revisions}`;
  }

  /**
   * Whether a save built on revision `base` would overwrite a list its tab hasn't seen. One with no `base` at all comes
   * from something that doesn't track them (a script), and one that never had a list (null) overwrites nothing if none is kept.
   */
  isBehind(base: unknown): boolean {
    if (base === undefined || (base === null && this.saved === null)) return false;
    return base !== this.revision();
  }

  /**
   * Keep `saved`, once it's on disk, and return its revision. With no edits in it there is no file, so a canvas only
   * opened leaves none. A list that couldn't be written isn't held either: the tab that sent it still has it to send.
   */
  async set(saved: object): Promise<string> {
    const before = this.saved;
    const kept = hasEdits(saved) ? saved : null;
    this.saved = kept;
    this.revisions++;
    const revision = this.revision();
    await this.queue(kept).catch((err: unknown) => {
      if (this.revision() === revision) {
        this.saved = before;
        this.revisions++;
      }
      throw err;
    });
    return revision;
  }

  clear(): Promise<void> {
    this.saved = null;
    this.revisions++;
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
