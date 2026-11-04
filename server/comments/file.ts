import { unwatchFile, watchFile } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Thread } from '../../src/shared/comment.ts';
import { formatComments, parseComments } from './format.ts';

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
    const text = await this.read();
    if (text === this.lastText) return 'unchanged';
    this.lastText = text;
    return (text === null ? [] : parseComments(text)) ?? 'unreadable';
  }

  /** Replace the file, or remove it when there are no threads left. */
  async write(threads: Thread[]): Promise<void> {
    if (!this.root) return;
    const file = this.path();
    if (!threads.length) {
      await fs.rm(file, { force: true });
      this.lastText = null;
      return;
    }
    const text = formatComments(threads);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, text);
    await fs.rename(tmp, file);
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
    return fs.readFile(this.path(), 'utf8').catch(() => null);
  }

  private path(): string {
    return path.join(this.root ?? '', '.canvas', 'comments.json');
  }
}
