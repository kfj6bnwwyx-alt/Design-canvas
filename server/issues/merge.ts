import { createHash } from 'node:crypto';
import { type IssueRef, MAX_MESSAGES, MAX_THREADS, type Thread } from '../../src/shared/comment.ts';
import { isId } from '../../src/shared/ids.ts';

export interface Merged {
  threads: Thread[];
  threadsAdded: number;
  messagesAdded: number;
  /** Open threads a closed issue resolved. */
  resolved: number;
  /** Issues pulled before whose threads were deleted here, so weren't added again. */
  notAgain: number;
  /** Messages a thread had no room for. */
  leftOut: number;
  /** Whether the threads changed, to know if their file needs writing. */
  changed: boolean;
  /** Every issue ever pulled, by address, sorted: what `.canvas/issues.json` lists. */
  pulled: string[];
}

/** An existing thread with what a pull has to add to it; everything made here stays as it is. */
const sameIssue = (a: IssueRef | undefined, b: IssueRef) =>
  !!a && a.number === b.number && a.url === b.url && !!a.closed === !!b.closed;

interface Enriched {
  thread: Thread;
  messages: number;
  resolved: boolean;
  leftOut: number;
}

function enrich(have: Thread, pulled: Thread): Enriched {
  const known = new Set(have.messages.map((m) => m.id));
  const room = Math.max(0, MAX_MESSAGES - have.messages.length);
  const unknown = pulled.messages.filter((m) => !known.has(m.id));
  const fresh = unknown.slice(0, room);
  const leftOut = unknown.length - fresh.length;
  // Only the turn to closed resolves, so a thread reopened here stays open; an open issue never reopens one.
  const resolved = !!pulled.issue?.closed && !have.issue?.closed && !have.resolved;
  const issue = pulled.issue && !sameIssue(have.issue, pulled.issue) ? pulled.issue : undefined;
  if (!fresh.length && !resolved && !issue) return { thread: have, messages: 0, resolved: false, leftOut };
  const thread: Thread = {
    ...have,
    ...(resolved && { resolved: true }),
    ...(issue && { issue }),
    messages: [...have.messages, ...fresh],
  };
  return { thread, messages: fresh.length, resolved, leftOut };
}

/** A short hash of the issue's address, the same every time, to tell apart the same number in two repositories. */
const urlHash = (url: string) => createHash('sha256').update(url).digest('hex').slice(0, 12);

/** The id a pulled issue's thread gets when `gh-<number>` is taken. */
export const threadIdFor = (number: number, url: string) => `gh-${number}-${urlHash(url)}`;

/** `gh-<number>` when that's free, else one with the address's hash; null in the unlikely case both are taken. */
function freeId(issue: IssueRef, taken: Set<string>): string | null {
  for (const id of [`gh-${issue.number}`, threadIdFor(issue.number, issue.url)]) {
    if (isId(id) && !taken.has(id)) return id;
  }
  return null;
}

/** The merge so far: the threads in order, by id, and those from an issue by its address. */
class Merging {
  readonly out: Omit<Merged, 'threads' | 'pulled' | 'changed'> = {
    threadsAdded: 0,
    messagesAdded: 0,
    resolved: 0,
    notAgain: 0,
    leftOut: 0,
  };
  changed = false;
  private readonly threads: Thread[];
  private readonly byUrl = new Map<string, number>();
  private readonly ids: Set<string>;

  constructor(
    existing: Thread[],
    private readonly before: Set<string>,
  ) {
    this.threads = [...existing];
    this.ids = new Set(existing.map((t) => t.id));
    existing.forEach((t, i) => {
      if (t.issue) this.byUrl.set(t.issue.url, i);
    });
  }

  take(p: Thread): void {
    const url = p.issue?.url;
    if (!url) return;
    const at = this.byUrl.get(url);
    if (at !== undefined) this.enrichAt(at, p);
    else if (this.before.has(url)) this.out.notAgain++;
    else this.add(p, url);
  }

  private enrichAt(at: number, p: Thread): void {
    const next = enrich(this.threads[at], p);
    this.out.messagesAdded += next.messages;
    this.out.leftOut += next.leftOut;
    if (next.resolved) this.out.resolved++;
    if (next.thread === this.threads[at]) return;
    this.threads[at] = next.thread;
    this.changed = true;
  }

  private add(p: Thread, url: string): void {
    const id = p.issue && freeId(p.issue, this.ids);
    if (!id || this.threads.length >= MAX_THREADS) return;
    this.ids.add(id);
    this.byUrl.set(url, this.threads.push({ ...p, id }) - 1);
    this.out.threadsAdded++;
    this.out.messagesAdded += p.messages.length;
    this.changed = true;
  }

  result(): Merged {
    const pulled = new Set([...this.before, ...this.byUrl.keys()]);
    return { ...this.out, threads: this.threads, changed: this.changed, pulled: [...pulled].sort() };
  }
}

/**
 * What's in `.canvas/comments.json` with the pulled threads merged in, and the issues pulled now and before. A pulled
 * issue goes with the thread made from it, found by the issue's address and never by id, since two repositories have
 * the same numbers; an issue pulled before whose thread is gone was deleted here, and stays deleted. Running it again on
 * its result changes nothing.
 */
export function mergeThreads(existing: Thread[], pulled: Thread[], pulledBefore: string[]): Merged {
  const merging = new Merging(existing, new Set(pulledBefore));
  for (const p of pulled) merging.take(p);
  return merging.result();
}
