import type { Actor, CommentActivity } from '../src/shared/activity.ts';
import {
  awaitingClaude,
  type CommentAnchor,
  type CommentMessage,
  cleanBody,
  MAX_MESSAGES,
  MAX_THREADS,
  requestIn,
  sortThreads,
  type Thread,
} from '../src/shared/comment.ts';
import { describedAnew } from '../src/shared/describedAgain.ts';
import type { ElementRef } from '../src/shared/elementRef.ts';
import { mentionsClaude } from '../src/shared/mentions.ts';
import type { RunChoice } from '../src/shared/runChoice.ts';
import { AskedFile, type AskedMap, stillAsked, waitingAsks } from './comments/asked.ts';
import { CommentsFile } from './comments/file.ts';
import { warnIfFailed } from './warn.ts';

let seq = 0;
/** Ids sort in creation order, even within one millisecond: time, then a counter, then a little randomness. */
const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 5)}`;

/** What a change does: the thread after it, and the activity event to log (none for a no-op). */
type Outcome =
  | { thread: Thread; event: CommentActivity; body?: string; run?: RunChoice }
  /** No event: nothing changed, unless `quietly`, which is written and shown and logged nowhere. */
  | { thread: Thread; event: null; quietly?: true }
  | string;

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
  private readonly file: CommentsFile;
  private readonly askedFile: AskedFile;
  /** Who asked about each waiting thread, as `.canvas/asked.json` has it: what a thread comes back with after a restart. */
  private remembered: AskedMap = new Map();
  /** The threads have been read since this started, so what is remembered was asked of this canvas. */
  private read = false;
  private readonly written = new Set<string>();
  /** Set while the file can't be read: changes are refused rather than written over it. */
  private problem: string | null = null;
  /** Starts at the clock, so a restarted canvas's revisions still beat the ones an open shell saw. */
  private rev = Date.now();

  constructor(
    /** The project folder to write `.canvas/comments.json` in; null to keep threads in memory only. */
    root: string | null,
    /** Every change, with a revision number that only goes up (so a client can drop older lists). */
    private readonly onChange: (threads: Thread[], rev: number) => void,
    private readonly onEvent: (
      event: CommentActivity,
      thread: Thread,
      who: Actor,
      body?: string,
      run?: RunChoice,
    ) => void = () => {},
  ) {
    this.file = new CommentsFile(root);
    this.askedFile = new AskedFile(root);
  }

  /** Pick up the threads in `.canvas/comments.json`. */
  load(): Promise<void> {
    return this.serial(async () => {
      this.remembered = await this.askedFile.load();
      await this.sync();
    });
  }

  /** Reload whenever the file changes outside the canvas; returns a function that stops watching. */
  watch(): () => void {
    return this.file.watch(() => {
      this.serial(async () => {
        if (await this.sync()) this.emit();
      }).catch(() => {});
    });
  }

  list(): Thread[] {
    return sortThreads([...this.threads.values()]);
  }

  get(id: string): Thread | undefined {
    return this.threads.get(id);
  }

  /** Whether this canvas wrote a message since it started, so its author is who it says: the file's could be anyone's. */
  wroteHere(messageId: string): boolean {
    return this.written.has(messageId);
  }

  /** The latest revision: goes up with every change. */
  revision(): number {
    return this.rev;
  }

  /** Why changes are refused right now (the file can't be read), or null. */
  trouble(): string | null {
    return this.problem;
  }

  /** Start a thread. Resolves to it, or why not. `hidden`: it's on a document Claude can't see, so `@Claude` asks nothing. */
  create(
    input: { anchor: CommentAnchor; breakpoint?: string; body: unknown },
    who: Actor,
    { hidden = false, run }: { hidden?: boolean; run?: RunChoice } = {},
  ): Promise<Thread | string> {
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
        ...(!hidden && askedBy(body, message, who)),
        createdAt: message.createdAt,
        messages: [message],
      };
      this.threads.set(thread.id, thread);
      return { thread, event: 'commented', body, run };
    }, who);
  }

  /** Add a reply. Replying to a resolved thread reopens it, as in Figma. `run`: what Claude is to run with, if asked. */
  reply(id: string, text: unknown, who: Actor, run?: RunChoice): Promise<Thread | string> {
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
      return { thread, event: 'replied', body, run };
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
  ask(id: string, asking: boolean, who: Actor, run?: RunChoice): Promise<Thread | string> {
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
      const about = requestIn(t)?.id;
      const askedClaude = { at: new Date().toISOString(), by: who.name, ...(about && { about }) };
      const thread: Thread = { ...t, askedClaude };
      this.threads.set(id, thread);
      return { thread, event: 'asked', run };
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

  /**
   * A comment's element as its live page says it now that the project names more to leave out (`describedAnew`). Not a
   * change anyone made: nothing is logged or asked of Claude, and nothing is written where the thread stays as it is.
   */
  describeAgain(id: string, element: ElementRef, wanted: readonly string[]): Promise<Thread | string> {
    return this.change(() => {
      const t = this.threads.get(id);
      if (!t) return `No thread with id ${id}.`;
      const anchor = describedAnew(t, element, wanted);
      if (!anchor) return { thread: t, event: null };
      const thread: Thread = { ...t, anchor };
      this.threads.set(id, thread);
      return { thread, event: null, quietly: true };
    });
  }

  /** Resolves once every change so far is on disk (for tests). */
  async flushed(): Promise<void> {
    await this.queue;
  }

  /** Threads pinned to `from` now belong to `to`: a draft's page became a real one. Throws if one couldn't be moved. */
  async movePage(from: string, to: string, who: Actor): Promise<void> {
    for (const { id, anchor, breakpoint } of this.list()) {
      if (!('page' in anchor) || anchor.page !== from) continue;
      const moved = await this.move(id, { ...anchor, page: to }, breakpoint, who);
      // One deleted meanwhile has nowhere to go; any other refusal is the file's.
      if (typeof moved === 'string' && this.threads.has(id)) throw new Error(moved);
    }
  }

  /** A document's file was renamed: the threads on it follow, as its cards do. */
  async moveDoc(from: string, to: string, who: Actor): Promise<void> {
    for (const { id, anchor } of this.list()) {
      if (anchor.kind === 'doc' && anchor.slug === from) await this.move(id, { kind: 'doc', slug: to }, undefined, who);
    }
  }

  /**
   * Run a change against the file as it is now: re-read it first (taking in
   * anyone else's threads), refuse while it can't be read, then write it back.
   */
  private change(apply: () => Outcome, who?: Actor): Promise<Thread | string> {
    return this.serial(async () => {
      if (await this.sync()) this.emit();
      if (this.problem) return this.problem;
      const out = apply();
      if (typeof out === 'string') return out;
      if (out.event || out.quietly) await this.save();
      if (out.event && who) this.onEvent(out.event, out.thread, who, out.body, out.run);
      return out.thread;
    });
  }

  private async save(): Promise<void> {
    await this.file.write(this.list());
    await this.keepAsks();
    this.emit();
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => {});
    return run;
  }

  /** Take in the file if it changed since we last saw it. True when the threads changed. */
  private async sync(): Promise<boolean> {
    const found = await this.file.changes();
    if (found === 'unchanged') return false;
    if (found === 'unreadable') {
      // Keep what we have, and touch nothing until the file reads again.
      this.problem = UNREADABLE;
      return false;
    }
    this.problem = null;
    // Who asked Claude isn't in the comments file (it comes with a clone), so it outlives a re-read of it: held here,
    // and after a restart in `.canvas/asked.json`.
    const held = (t: Thread) => this.threads.get(t.id)?.askedClaude ?? this.remembered.get(t.id);
    const asked = found.map((t) => (held(t) ? { ...t, askedClaude: held(t) } : t));
    this.threads = new Map((this.read ? asked : asked.map(stillAsked)).map((t) => [t.id, t]));
    this.read = true;
    await this.keepAsks();
    return true;
  }

  /** Write down who's waiting on Claude: a thread answered or deleted drops out. A file that won't write refuses nothing. */
  private async keepAsks(): Promise<void> {
    this.remembered = waitingAsks(this.threads.values());
    await this.askedFile.save(this.remembered).catch(warnIfFailed('keeping who asked Claude'));
  }

  private emit(): void {
    this.onChange(this.list(), ++this.rev);
  }

  private message(body: string, author: Actor): CommentMessage {
    const id = newId('m');
    this.written.add(id);
    return { id, author, body, createdAt: new Date().toISOString() };
  }
}

/** A person's message that mentions @Claude hands the thread to Claude, as Ask Claude does. */
function askedBy(body: string, message: CommentMessage, who: Actor): Pick<Thread, 'askedClaude'> {
  if (who.kind !== 'person' || !mentionsClaude(body)) return {};
  return { askedClaude: { at: message.createdAt, by: who.name, about: message.id } };
}
