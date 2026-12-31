import { createHash, randomBytes } from 'node:crypto';
import { NO_PAGE_KEY, NO_PAGE_KEY_LINK } from '../src/shared/pageKey.ts';

/** The most kept: enough for every browser and tab of a day, with the one longest unused let go. */
const MOST = 500;

const secret = () => randomBytes(32).toString('base64url');
/** What is kept is a hash, looked up whole, so neither the time it takes nor what's in memory gives one away. */
const hashed = (text: string) => createHash('sha256').update(text).digest('base64url');

interface Options {
  /** The run that is going or about to, if any: a program of its could be what asks for a key then. */
  run: () => string | undefined;
  /**
   * A page was refused one: this pass, in a link where the person started the canvas, is a way in. Left out where that is
   * no terminal, since an agent that started the canvas reads what it prints.
   */
  onRefused?: (pass: string) => void;
}

/**
 * The keys the canvas's own pages act with. One is given to whoever asks with the canvas's Origin while no run is going,
 * since only the person's own programs are there then, and to nobody while one is, except once for the link in their
 * terminal. The browser keeps its key (src/shell/pageKey.ts); here they are in memory alone, so one is good for this
 * start of the canvas and no other, and never in a file of the project, a screen, an event or an MCP answer.
 */
export class PageKeys {
  /** By when each was last used, the longest ago first. */
  private readonly keys = new Set<string>();
  /** The link's pass, until it's used or no run is going, and the run it was last printed in. */
  private link: string | undefined;
  private linkedIn: string | undefined;

  constructor(private readonly o: Options) {}

  /** A key for a page: the one it has if that is good, else a new one, or null while a run is going. */
  give({ key, pass }: { key?: unknown; pass?: unknown }): string | null {
    if (this.holds(key)) return key as string;
    const run = this.o.run();
    if (run !== undefined && !this.spend(pass)) {
      this.offerLink(run);
      return null;
    }
    if (run === undefined) this.link = undefined;
    const given = secret();
    this.keep(given);
    return given;
  }

  /** Whether this is a key that was given; one in use is kept longest. */
  holds(key: unknown): boolean {
    if (typeof key !== 'string' || !this.keys.has(hashed(key))) return false;
    this.keep(key);
    return true;
  }

  /** What a page that was refused is told. */
  get refusal(): string {
    return this.o.onRefused ? NO_PAGE_KEY_LINK : NO_PAGE_KEY;
  }

  private keep(key: string) {
    const id = hashed(key);
    this.keys.delete(id);
    this.keys.add(id);
    if (this.keys.size > MOST) this.keys.delete(this.keys.values().next().value as string);
  }

  private spend(pass: unknown): boolean {
    if (typeof pass !== 'string' || this.link === undefined || hashed(pass) !== this.link) return false;
    this.link = undefined;
    return true;
  }

  /** Once a run, whoever asks and however often. */
  private offerLink(run: string) {
    if (!this.o.onRefused || this.linkedIn === run) return;
    this.linkedIn = run;
    const pass = secret();
    this.link = hashed(pass);
    this.o.onRefused(pass);
  }
}
