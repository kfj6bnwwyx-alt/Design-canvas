import { unwatchFile, watchFile } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Actor, CommentActivity } from '../src/shared/activity.ts';
import {
  type CommentAnchor,
  type CommentMessage,
  cleanBody,
  MAX_MESSAGES,
  MAX_THREADS,
  parseThread,
  sortThreads,
  type Thread,
} from '../src/shared/comment.ts';

export const COMMENTS_VERSION = 1;

/** The note at the top of `.canvas/comments.json`, for an LLM (or person) reading it without MCP. */
const FILE_NOTE =
  'Comment threads from the canvas, pinned to elements (anchor.selector, text, html on anchor.page), spots on a ' +
  'screen or spots on the canvas. Each thread is one entry keyed by id. Written by the canvas; edit through it.';

/** How often to look for changes made outside the canvas (a git pull, a teammate's merge). */
const WATCH_INTERVAL = 1000;

let seq = 0;
/** Ids sort in creation order, even within one millisecond: time, then a counter, then a little randomness. */
const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 5)}`;

/**
 * Comment threads, by id, mirrored into `.canvas/comments.json` with stable
 * ordering so the file diffs and merges well. A change to the file from
 * outside (pulling a teammate's comments) is picked up while running.
 */
export class CommentStore {
  private threads = new Map<string, Thread>();
  private writing: Promise<void> = Promise.resolve();
  /** What the canvas last wrote or read, to tell its own writes from someone else's. */
  private lastText: string | null = null;

  constructor(
    /** The project folder to write `.canvas/comments.json` in; null to keep threads in memory only. */
    private readonly root: string | null,
    private readonly onChange: (threads: Thread[]) => void,
    private readonly onEvent: (event: CommentActivity, thread: Thread, who: Actor, body?: string) => void = () => {},
  ) {}

  /** Pick up the threads in `.canvas/comments.json`. */
  async load(): Promise<void> {
    const text = await this.read();
    if (text !== null) this.adopt(text);
  }

  /** Reload whenever the file changes outside the canvas; returns a function that stops watching. */
  watch(): () => void {
    if (!this.root) return () => {};
    const file = this.file();
    const onChange = () => {
      // After our own pending writes, so a write in flight isn't mistaken for someone else's.
      this.writing = this.writing.then(async () => {
        const text = await this.read();
        if (text === this.lastText) return;
        if (text === null) this.threads = new Map();
        else this.adopt(text);
        this.lastText = text;
        this.onChange(this.list());
      });
    };
    watchFile(file, { interval: WATCH_INTERVAL, persistent: false }, onChange);
    return () => unwatchFile(file, onChange);
  }

  list(): Thread[] {
    return sortThreads([...this.threads.values()]);
  }

  get(id: string): Thread | undefined {
    return this.threads.get(id);
  }

  /** Start a thread. Returns it, or why not. */
  create(input: { anchor: CommentAnchor; breakpoint?: string; body: unknown }, who: Actor): Thread | string {
    const body = cleanBody(input.body);
    if (!body) return 'A comment needs some text (at most 10,000 characters).';
    if (this.threads.size >= MAX_THREADS) return `There are already ${MAX_THREADS} threads; delete some first.`;
    const message = this.message(body, who);
    const thread: Thread = {
      id: newId('t'),
      anchor: input.anchor,
      ...(input.breakpoint && { breakpoint: input.breakpoint.slice(0, 64) }),
      resolved: false,
      createdAt: message.createdAt,
      messages: [message],
    };
    this.threads.set(thread.id, thread);
    this.onEvent('commented', thread, who, body);
    this.changed();
    return thread;
  }

  /** Add a reply. Replying to a resolved thread reopens it, as in Figma. */
  reply(id: string, text: unknown, who: Actor): Thread | string {
    const t = this.threads.get(id);
    if (!t) return `No thread with id ${id}.`;
    const body = cleanBody(text);
    if (!body) return 'A reply needs some text (at most 10,000 characters).';
    if (t.messages.length >= MAX_MESSAGES) return 'This thread is full; start a new one.';
    const next: Thread = { ...t, resolved: false, messages: [...t.messages, this.message(body, who)] };
    this.threads.set(id, next);
    this.onEvent('replied', next, who, body);
    this.changed();
    return next;
  }

  setResolved(id: string, resolved: boolean, who: Actor): Thread | string {
    const t = this.threads.get(id);
    if (!t) return `No thread with id ${id}.`;
    if (t.resolved === resolved) return t;
    const next = { ...t, resolved };
    this.threads.set(id, next);
    this.onEvent(resolved ? 'resolved' : 'reopened', next, who);
    this.changed();
    return next;
  }

  /** Pin a thread somewhere new: its element changed beyond recognition, or it was on the wrong one. */
  move(id: string, anchor: CommentAnchor, breakpoint: string | undefined, who: Actor): Thread | string {
    const t = this.threads.get(id);
    if (!t) return `No thread with id ${id}.`;
    const { breakpoint: _, ...rest } = t;
    const next: Thread = { ...rest, anchor, ...(breakpoint && { breakpoint: breakpoint.slice(0, 64) }) };
    this.threads.set(id, next);
    this.onEvent('moved', next, who);
    this.changed();
    return next;
  }

  remove(id: string, who: Actor): Thread | string {
    const t = this.threads.get(id);
    if (!t) return `No thread with id ${id}.`;
    this.threads.delete(id);
    this.onEvent('deleted', t, who);
    this.changed();
    return t;
  }

  /** Resolves once `.canvas/comments.json` reflects every change so far (for tests). */
  flushed(): Promise<void> {
    return this.writing;
  }

  private message(body: string, author: Actor): CommentMessage {
    return { id: newId('m'), author, body, createdAt: new Date().toISOString() };
  }

  private adopt(text: string): void {
    this.lastText = text;
    this.threads = new Map(parseComments(text).map((t) => [t.id, t]));
  }

  private changed(): void {
    const list = this.list();
    this.onChange(list);
    // Writes run one after another, so the file always ends up with the latest list.
    this.writing = this.writing.then(() => this.write(list)).catch(() => {});
  }

  private async write(list: Thread[]): Promise<void> {
    if (!this.root) return;
    const file = this.file();
    if (!list.length) {
      this.lastText = null;
      await fs.rm(file, { force: true });
      return;
    }
    const text = formatComments(list);
    this.lastText = text;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, text);
    await fs.rename(tmp, file);
  }

  private async read(): Promise<string | null> {
    if (!this.root) return null;
    return fs.readFile(this.file(), 'utf8').catch(() => null);
  }

  private file(): string {
    return path.join(this.root ?? '', '.canvas', 'comments.json');
  }
}

/** Threads from the file's text; a damaged or unknown file gives none, a damaged thread is skipped. */
export function parseComments(text: string): Thread[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (typeof data !== 'object' || data === null) return [];
  const { version, threads } = data as { version?: unknown; threads?: unknown };
  if (version !== COMMENTS_VERSION || typeof threads !== 'object' || !threads) return [];
  const out: Thread[] = [];
  for (const [id, v] of Object.entries(threads)) {
    const t = parseThread(v);
    // The key is the id: a hand-edited entry whose id disagrees is skipped rather than guessed at.
    if (t && t.id === id) out.push(t);
    if (out.length === MAX_THREADS) break;
  }
  return out;
}

/**
 * The file's text: threads keyed by id in creation order, every field in a
 * fixed order, so two people's additions merge as separate hunks.
 */
export function formatComments(threads: Thread[]): string {
  const entries = sortThreads(threads).map((t) => [
    t.id,
    {
      id: t.id,
      anchor: t.anchor,
      ...(t.breakpoint && { breakpoint: t.breakpoint }),
      resolved: t.resolved,
      createdAt: t.createdAt,
      messages: t.messages.map((m) => ({ id: m.id, author: m.author, body: m.body, createdAt: m.createdAt })),
    },
  ]);
  return `${JSON.stringify({ note: FILE_NOTE, version: COMMENTS_VERSION, threads: Object.fromEntries(entries) }, null, 2)}\n`;
}
