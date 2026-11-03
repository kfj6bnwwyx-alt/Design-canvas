import { unwatchFile, watchFile } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Actor, CommentActivity } from '../src/shared/activity.ts';
import {
  awaitingClaude,
  type CommentAnchor,
  type CommentMessage,
  cleanBody,
  MAX_MESSAGES,
  MAX_THREADS,
  parseThread,
  sortThreads,
  type Thread,
} from '../src/shared/comment.ts';
import { mentionsClaude } from '../src/shared/mentions.ts';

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

/** What a change does: the thread after it, and the activity event to log (none for a no-op). */
type Outcome = { thread: Thread; event: CommentActivity | null; body?: string } | string;

const UNREADABLE =
  "`.canvas/comments.json` can't be read (a merge conflict, or written by a newer canvas), so changes are " +
  'held back to keep it intact. Fix the file, then try again.';

/**
 * Comment threads, by id, mirrored into `.canvas/comments.json` with stable
 * ordering so the file diffs and merges well. A change to the file from
 * outside (pulling a teammate's comments) is picked up while running, and
 * every change first re-reads the file, so it never writes over one.
 */
export class CommentStore {
  private threads = new Map<string, Thread>();
  /** Every read and write, one after another. */
  private queue: Promise<unknown> = Promise.resolve();
  /** The file's text as last read or written, to tell our own writes from someone else's. */
  private lastText: string | null = null;
  /** Set while the file can't be read: changes are refused rather than written over it. */
  private problem: string | null = null;
  /** Starts at the clock, so a restarted canvas's revisions still beat the ones an open shell saw. */
  private rev = Date.now();

  constructor(
    /** The project folder to write `.canvas/comments.json` in; null to keep threads in memory only. */
    private readonly root: string | null,
    /** Every change, with a revision number that only goes up (so a client can drop older lists). */
    private readonly onChange: (threads: Thread[], rev: number) => void,
    private readonly onEvent: (event: CommentActivity, thread: Thread, who: Actor, body?: string) => void = () => {},
  ) {}

  /** Pick up the threads in `.canvas/comments.json`. */
  load(): Promise<void> {
    return this.serial(async () => {
      await this.sync();
    });
  }

  /** Reload whenever the file changes outside the canvas; returns a function that stops watching. */
  watch(): () => void {
    if (!this.root) return () => {};
    const file = this.file();
    const onChange = () => {
      this.serial(async () => {
        if (await this.sync()) this.emit();
      }).catch(() => {});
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

  /** The latest revision: goes up with every change. */
  revision(): number {
    return this.rev;
  }

  /** Why changes are refused right now (the file can't be read), or null. */
  trouble(): string | null {
    return this.problem;
  }

  /** Start a thread. Resolves to it, or why not. */
  create(input: { anchor: CommentAnchor; breakpoint?: string; body: unknown }, who: Actor): Promise<Thread | string> {
    return this.change(() => {
      const body = cleanBody(input.body);
      if (!body) return 'A comment needs some text (at most 10,000 characters).';
      if (this.threads.size >= MAX_THREADS) return `There are already ${MAX_THREADS} threads; delete some first.`;
      const message = this.message(body, who);
      const thread: Thread = {
        id: newId('t'),
        anchor: input.anchor,
        ...(input.breakpoint && { breakpoint: input.breakpoint.slice(0, 64) }),
        resolved: false,
        ...askedBy(body, message, who),
        createdAt: message.createdAt,
        messages: [message],
      };
      this.threads.set(thread.id, thread);
      return { thread, event: 'commented', body };
    }, who);
  }

  /** Add a reply. Replying to a resolved thread reopens it, as in Figma. */
  reply(id: string, text: unknown, who: Actor): Promise<Thread | string> {
    return this.change(() => {
      const t = this.threads.get(id);
      if (!t) return `No thread with id ${id}.`;
      const body = cleanBody(text);
      if (!body) return 'A reply needs some text (at most 10,000 characters).';
      if (t.messages.length >= MAX_MESSAGES) return 'This thread is full; start a new one.';
      const message = this.message(body, who);
      const thread: Thread = {
        ...t,
        resolved: false,
        ...askedBy(body, message, who),
        messages: [...t.messages, message],
      };
      this.threads.set(id, thread);
      return { thread, event: 'replied', body };
    }, who);
  }

  setResolved(id: string, resolved: boolean, who: Actor): Promise<Thread | string> {
    return this.change(() => {
      const t = this.threads.get(id);
      if (!t) return `No thread with id ${id}.`;
      if (t.resolved === resolved) return { thread: t, event: null };
      const thread = { ...t, resolved };
      this.threads.set(id, thread);
      return { thread, event: resolved ? 'resolved' : 'reopened' };
    }, who);
  }

  /**
   * Hand a thread to Claude, or take it back. Asking again after Claude
   * answered puts it back in Claude's queue (a fresh time).
   */
  ask(id: string, asking: boolean, who: Actor): Promise<Thread | string> {
    return this.change(() => {
      const t = this.threads.get(id);
      if (!t) return `No thread with id ${id}.`;
      if (!asking) {
        if (!t.askedClaude) return { thread: t, event: null };
        const { askedClaude: _, ...rest } = t;
        this.threads.set(id, rest);
        return { thread: rest, event: 'unasked' };
      }
      if (t.resolved) return 'This thread is resolved; reopen it first.';
      if (awaitingClaude(t)) return { thread: t, event: null };
      const thread: Thread = { ...t, askedClaude: { at: new Date().toISOString(), by: who.name } };
      this.threads.set(id, thread);
      return { thread, event: 'asked' };
    }, who);
  }

  /** Pin a thread somewhere new: its element changed beyond recognition, or it was on the wrong one. */
  move(id: string, anchor: CommentAnchor, breakpoint: string | undefined, who: Actor): Promise<Thread | string> {
    return this.change(() => {
      const t = this.threads.get(id);
      if (!t) return `No thread with id ${id}.`;
      const { breakpoint: _, ...rest } = t;
      const thread: Thread = { ...rest, anchor, ...(breakpoint && { breakpoint: breakpoint.slice(0, 64) }) };
      this.threads.set(id, thread);
      return { thread, event: 'moved' };
    }, who);
  }

  remove(id: string, who: Actor): Promise<Thread | string> {
    return this.change(() => {
      const thread = this.threads.get(id);
      if (!thread) return `No thread with id ${id}.`;
      this.threads.delete(id);
      return { thread, event: 'deleted' };
    }, who);
  }

  /** Resolves once every change so far is on disk (for tests). */
  async flushed(): Promise<void> {
    await this.queue;
  }

  /** Threads pinned to `from` now belong to `to`: a draft's page became a real one. */
  async movePage(from: string, to: string, who: Actor): Promise<void> {
    for (const { id, anchor, breakpoint } of this.list()) {
      if (anchor.kind !== 'canvas' && anchor.page === from)
        await this.move(id, { ...anchor, page: to }, breakpoint, who);
    }
  }

  /**
   * Run a change against the file as it is now: re-read it first (taking in
   * anyone else's threads), refuse while it can't be read, then write it back.
   */
  private change(apply: () => Outcome, who: Actor): Promise<Thread | string> {
    return this.serial(async () => {
      if (await this.sync()) this.emit();
      if (this.problem) return this.problem;
      const out = apply();
      if (typeof out === 'string' || !out.event) return typeof out === 'string' ? out : out.thread;
      await this.write();
      this.emit();
      this.onEvent(out.event, out.thread, who, out.body);
      return out.thread;
    });
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => {});
    return run;
  }

  /** Take in the file if it changed since we last saw it. True when the threads changed. */
  private async sync(): Promise<boolean> {
    const text = await this.read();
    if (text === this.lastText) return false;
    this.lastText = text;
    const parsed = text === null ? [] : parseComments(text);
    if (!parsed) {
      // Keep what we have, and touch nothing until the file reads again.
      this.problem = UNREADABLE;
      return false;
    }
    this.problem = null;
    this.threads = new Map(parsed.map((t) => [t.id, t]));
    return true;
  }

  private emit(): void {
    this.onChange(this.list(), ++this.rev);
  }

  private message(body: string, author: Actor): CommentMessage {
    return { id: newId('m'), author, body, createdAt: new Date().toISOString() };
  }

  private async write(): Promise<void> {
    if (!this.root) return;
    const file = this.file();
    const list = this.list();
    if (!list.length) {
      await fs.rm(file, { force: true });
      this.lastText = null;
      return;
    }
    const text = formatComments(list);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, text);
    await fs.rename(tmp, file);
    this.lastText = text;
  }

  private async read(): Promise<string | null> {
    if (!this.root) return null;
    return fs.readFile(this.file(), 'utf8').catch(() => null);
  }

  private file(): string {
    return path.join(this.root ?? '', '.canvas', 'comments.json');
  }
}

/** Threads from the file's text; null when it isn't ours to read (not JSON, another version), a damaged thread is skipped. */
export function parseComments(text: string): Thread[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { version, threads } = data as { version?: unknown; threads?: unknown };
  if (version !== COMMENTS_VERSION || typeof threads !== 'object' || !threads) return null;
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
      ...(t.askedClaude && { askedClaude: { at: t.askedClaude.at, by: t.askedClaude.by } }),
      createdAt: t.createdAt,
      messages: t.messages.map((m) => ({ id: m.id, author: m.author, body: m.body, createdAt: m.createdAt })),
    },
  ]);
  return `${JSON.stringify({ note: FILE_NOTE, version: COMMENTS_VERSION, threads: Object.fromEntries(entries) }, null, 2)}\n`;
}

/** A person's message that mentions @Claude hands the thread to Claude, as Ask Claude does. */
function askedBy(body: string, message: CommentMessage, who: Actor): Pick<Thread, 'askedClaude'> {
  return who.kind === 'person' && mentionsClaude(body) ? { askedClaude: { at: message.createdAt, by: who.name } } : {};
}
