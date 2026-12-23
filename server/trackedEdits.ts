import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { EditsFileSaying } from '../src/shared/trackedEdits.ts';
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
import { hasEdits, lookAtEditsFile, readEditsText } from './trackedOutside.ts';

/** The most one save of the edits may be, in bytes of JSON. */
export const MAX_TRACKED = 2_000_000;

/** Stands for a file too large to read, which is kept like any other it can't read. */
const UNREADABLE_TEXT = '\0';

/**
 * The edits made on the canvas, sent or not, in `.canvas/tracked-edits.json`: the canvas's side of each one (the
 * changes, the values they went between, their group and choice), so they are the same in every browser and shared
 * through git like the board. The server only stores them; the shell validates what it reads back
 * (`parseSavedEdits`), as it does for anything from `.canvas/`. What Claude is given to apply is `edits.json`.
 *
 * Each list kept has a revision, in memory only: a tab saves on the one it last had, and a save built on another is
 * held back (`isBehind`) for the tab to merge, so two browsers never save over each other's edits. The file changed by
 * anything else (`watch`, `refresh`) is a new revision too, merged the same way.
 */
export class TrackedEditsFile {
  private saved: object | null = null;
  private writing: Promise<void> = Promise.resolve();
  /** Names this run of the canvas in its revisions, so one from an earlier run never passes for one of this. */
  private readonly run = randomUUID().slice(0, 8);
  private revisions = 0;
  /** The file's text as last written or read here, to tell what someone else wrote. */
  private lastText: string | null = null;
  private changed: (revision: string) => void = () => {};
  private said: (saying: EditsFileSaying) => void = () => {};
  private saidUnreadable: string | null = null;
  /** Something the person should know as the canvas starts: a file that couldn't be read. */
  notice: string | null = null;

  constructor(private readonly root: string) {}

  async load(): Promise<void> {
    const text = await this.read();
    if (text === null) return;
    const list = readEditsText(text);
    if (list) {
      this.saved = hasEdits(list) ? list : null;
      this.lastText = text;
      return;
    }
    const kept = await this.keepAside();
    this.notice = `The saved edits couldn't be read, so none are listed. The old file is ${kept}.`;
  }

  /** Hear of a file that can't be read, found while running. One listener: the canvas's events. */
  onSaid(listener: (saying: EditsFileSaying) => void): void {
    this.said = listener;
  }

  /**
   * Hear the file changed by anything but this (a git pull, a second canvas) and take the list it now holds as a new
   * revision, for the tabs to merge with theirs. What this writes itself isn't heard. Returns a function that stops.
   */
  watch(onChanged: (revision: string) => void, wait?: number): () => void {
    this.changed = onChanged;
    return watchFolder(
      path.dirname(this.file()),
      () => {
        this.refresh().catch(() => {});
      },
      wait,
    );
  }

  /** Look at the file now, so a save made before the watcher has heard of a change doesn't write over it. */
  refresh(): Promise<void> {
    return this.chain(() => this.look());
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

  private async look(): Promise<void> {
    const revisions = this.revisions;
    const text = await this.read();
    // A save that came in while this read is already on its way to the file.
    if (revisions !== this.revisions) return;
    const found = lookAtEditsFile(this.lastText, this.saved, text);
    this.sayWhetherReadable(found.kind === 'unreadable' ? text : null, text !== null);
    if (found.kind === 'gone') this.lastText = null;
    if (found.kind === 'same') this.lastText = text;
    if (found.kind !== 'changed') return;
    this.lastText = text;
    this.saved = hasEdits(found.list) ? found.list : null;
    this.revisions++;
    this.changed(this.revision());
  }

  /** Say once that a text can't be read, and once that the file reads again. */
  private sayWhetherReadable(unreadable: string | null, there: boolean): void {
    if (unreadable !== null) {
      if (unreadable === this.saidUnreadable) return;
      this.saidUnreadable = unreadable;
      this.said({ kind: 'unreadable' });
    } else if (there && this.saidUnreadable !== null) {
      this.saidUnreadable = null;
      this.said({ kind: 'readable' });
    }
  }

  private async read(): Promise<string | null> {
    return readOwnFile(this.root, this.file()).catch((err: unknown) => {
      if (isFileError(err)) throw err;
      return UNREADABLE_TEXT;
    });
  }

  private async keepAside(): Promise<string> {
    const kept = await setAsideOwnFile(this.root, this.file());
    await keepLocalFilesOutOfGit(this.root).catch(() => {});
    this.lastText = null;
    return kept;
  }

  /** Before the file is replaced or removed: text this canvas didn't write and can't read is kept first. */
  private async keepIfUnreadable(): Promise<void> {
    const text = await this.read();
    if (text === null || text === this.lastText || readEditsText(text)) return;
    const kept = await this.keepAside();
    this.saidUnreadable = null;
    this.said({ kind: 'kept', kept });
  }

  private chain(step: () => Promise<void>): Promise<void> {
    const done = this.writing.then(step);
    this.writing = done.catch(() => {});
    return done;
  }

  /** Writes run in order, each replacing the file whole. */
  private queue(saved: object | null): Promise<void> {
    return this.chain(() => this.write(saved));
  }

  private async write(saved: object | null): Promise<void> {
    await this.keepIfUnreadable();
    if (!saved) {
      await removeOwnFile(this.root, this.file());
      this.lastText = null;
      return;
    }
    const text = `${JSON.stringify(saved, null, 2)}\n`;
    await writeOwnFile(this.root, this.file(), text);
    this.lastText = text;
  }

  private file(): string {
    return canvasFile(this.root, 'tracked-edits.json');
  }
}
