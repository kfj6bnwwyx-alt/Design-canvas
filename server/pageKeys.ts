import { createHash, randomBytes } from 'node:crypto';
import type { PageGrant } from '../src/shared/pageKey.ts';

/** How long a pass is good for once its page has gone, which is about to load again or is closed for good. */
const RELOAD_MS = 60_000;
/** How long the link in the terminal is good for, and how long before another is printed. */
const LINK_MS = 5 * 60_000;
/** The most kept of each: enough for every tab and reload of a day, with the oldest let go. */
const MOST = 500;

const secret = () => randomBytes(32).toString('base64url');
/** What is kept is a hash, looked up whole, so neither the time it takes nor what's in memory gives one away. */
const hashed = (text: string) => createHash('sha256').update(text).digest('base64url');

/** Something added last is let go last. */
function keep(all: Map<string, number>, text: string, until: number) {
  const id = hashed(text);
  all.delete(id);
  all.set(id, until);
  if (all.size > MOST) all.delete(all.keys().next().value as string);
}

interface Options {
  /** Whether an agent's run is going, or about to: a program of its could be what asks for a key then. */
  isWorking: () => boolean;
  /** A page was refused one: this pass, in a link where the person started the canvas, is a way in no run can read. */
  onRefused: (pass: string) => void;
  now?: () => number;
}

/**
 * The keys the canvas's own pages act with. One is given to whoever asks with the canvas's Origin while no run is going,
 * since only the person's own programs are there then, and to nobody while one is, except for a pass: a page that has a
 * key has a pass too, good once, for when it's loaded again. All are in memory alone: never in a file, a screen, an
 * event or an MCP answer.
 */
export class PageKeys {
  private readonly keys = new Map<string, number>();
  private readonly passes = new Map<string, number>();
  private linkedAt = Number.NEGATIVE_INFINITY;
  private readonly now: () => number;

  constructor(private readonly o: Options) {
    this.now = o.now ?? Date.now;
  }

  /** A new key and pass, or null while a run is going and `pass` is none that was given. */
  give(pass: unknown): PageGrant | null {
    // Used up even where it wasn't needed.
    const known = this.spend(pass);
    if (!known && this.o.isWorking()) {
      this.offerLink();
      return null;
    }
    const grant = { key: secret(), pass: secret() };
    keep(this.keys, grant.key, Number.POSITIVE_INFINITY);
    keep(this.passes, grant.pass, Number.POSITIVE_INFINITY);
    return grant;
  }

  /** Whether this is a key that was given; one in use is kept longest. */
  holds(key: unknown): boolean {
    if (typeof key !== 'string' || !this.keys.has(hashed(key))) return false;
    keep(this.keys, key, Number.POSITIVE_INFINITY);
    return true;
  }

  /** The page that has this pass is going: it's good for a moment more, in case that is a reload. */
  leaving(pass: unknown): void {
    if (typeof pass === 'string' && this.passes.has(hashed(pass))) keep(this.passes, pass, this.now() + RELOAD_MS);
  }

  private spend(pass: unknown): boolean {
    if (typeof pass !== 'string') return false;
    const id = hashed(pass);
    const until = this.passes.get(id);
    this.passes.delete(id);
    return until !== undefined && this.now() < until;
  }

  private offerLink() {
    const now = this.now();
    if (now - this.linkedAt < LINK_MS) return;
    this.linkedAt = now;
    const pass = secret();
    keep(this.passes, pass, now + LINK_MS);
    this.o.onRefused(pass);
  }
}
