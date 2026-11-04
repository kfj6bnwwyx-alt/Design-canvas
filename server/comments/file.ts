import { unwatchFile, watchFile } from 'node:fs';
import type { Thread } from '../../src/shared/comment.ts';
import { canvasFile, readOwnFile, removeOwnFile, writeOwnFile } from '../ownFile.ts';
import { warnIfFailed } from '../warn.ts';
import { formatComments, parseComments, storedThreads } from './format.ts';

/** How often to look for changes made outside the canvas (a git pull, a teammate's merge). */
const WATCH_INTERVAL = 1000;

/** What a look at the file found: nothing new, text that can't be read, or its threads. */
export type FileChange = 'unchanged' | 'unreadable' | Thread[];

/** `.canvas/comments.json`. With no project folder there's no file: it's always empty and writes go nowhere. */
export class CommentsFile {
  /** The file's text as last read or written, to tell our own writes from someone else's. */
  private lastText: string | null = null;

  constructor(private readonly root: string | null) {}

  /** What's changed since we last saw the file. */
  async changes(): Promise<FileChange> {
    let text: string | null;
    try {
      text = await this.read();
    } catch {
      // There, but not readable: it isn't gone, so nothing may write over it.
      return 'unreadable';
    }
    if (text === this.lastText) return 'unchanged';
    this.lastText = text;
    if (text === null) return [];
    const threads = parseComments(text);
    if (threads && storedThreads(text) > threads.length) await this.keepCopy(text);
    return threads ?? 'unreadable';
  }

  /** Threads that couldn't be read go when the file is next written, so what it held is kept beside it. */
  private async keepCopy(text: string): Promise<void> {
    if (!this.root) return;
    const copy = `${this.path()}.damaged`;
    await writeOwnFile(this.root, copy, text).catch(warnIfFailed('keeping damaged comments'));
    console.error(`canvas: some comment threads couldn't be read; the file as it was is in ${copy}`);
  }

  /** Replace the file, or remove it when there are no threads left. */
  async write(threads: Thread[]): Promise<void> {
    if (!this.root) return;
    const file = this.path();
    if (!threads.length) {
      await removeOwnFile(this.root, file);
      this.lastText = null;
      return;
    }
    const text = formatComments(threads);
    await writeOwnFile(this.root, file, text);
    this.lastText = text;
  }

  /** Hear whenever the file changes; returns a function that stops watching. */
  watch(onChange: () => void): () => void {
    if (!this.root) return () => {};
    const file = this.path();
    watchFile(file, { interval: WATCH_INTERVAL, persistent: false }, onChange);
    return () => unwatchFile(file, onChange);
  }

  private async read(): Promise<string | null> {
    if (!this.root) return null;
    return readOwnFile(this.root, this.path());
  }

  private path(): string {
    return canvasFile(this.root ?? '', 'comments.json');
  }
}
