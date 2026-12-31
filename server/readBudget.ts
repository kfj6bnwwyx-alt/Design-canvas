// What reading a project's text may take. A clone's files are untrusted and the server is one thread, so whatever goes
// through one takes a budget from here: steps, by the text's length, with the clock behind them. A read that runs out ends
// as *not read*, is named in the detection notes, and isn't tried again until the file changes. A regular expression
// can't be stopped part way, so each one given project text must also be one that never goes back over it
// (`textScan.ts` has the pieces for that; `hostileText.test.ts` holds every reader to it).

import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

/** What is thrown when a text has had its share: nothing said of it so far stands. */
export class TookTooLong extends Error {
  constructor() {
    super('It takes too long to go through.');
  }
}

/** How often each character of a text may be gone over, and the steps the smallest may have. */
const AGAIN = 40;
const LEAST = 500_000;
/** Steps between looks at the clock. */
const LOOK_EVERY = 20_000;

/** How long one read may take, in ms, whatever its steps: well past what a slow machine needs for them. */
export const READ_MS = 2000;

interface Share {
  left: number;
  toLook: number;
  until: number;
}

/** The share of the read going on. Reads are never awaited part way, so there is one at a time. */
let share: Share | null = null;

/** Take the steps a stretch of reading costs. Outside any read it costs nothing. */
export function spend(steps = 1): void {
  if (!share) return;
  share.left -= steps;
  share.toLook -= steps;
  if (share.left < 0) throw new TookTooLong();
  if (share.toLook > 0) return;
  share.toLook = LOOK_EVERY;
  if (performance.now() > share.until) throw new TookTooLong();
}

export type Read<T> = { read: true; value: T } | { read: false };

/** Run a read, its running out (of steps, or of stack in text nested too deep) being an answer. */
export function attempt<T>(read: () => T): Read<T> {
  try {
    return { read: true, value: read() };
  } catch (error) {
    if (error instanceof TookTooLong || error instanceof RangeError) return { read: false };
    throw error;
  }
}

/** Run a read with the share of a text this long. One inside another goes on from that one's share. */
export function bounded<T>(length: number, read: () => T, ms = READ_MS): Read<T> {
  if (share) return { read: true, value: read() };
  share = { left: length * AGAIN + LEAST, toLook: LOOK_EVERY, until: performance.now() + ms };
  try {
    return attempt(read);
  } finally {
    share = null;
  }
}

/** The texts that ran out, by what they were read for and their name: what each held then. */
const ranOut = new Map<string, string>();
const MOST_KEPT = 500;

/** What one look at a project has left, in ms, for all its files: many that each take a while add up. */
interface Whole {
  left: number;
}
export const WHOLE_MS = 3000;

const unreadHere = new AsyncLocalStorage<{ names: Set<string>; whole: Whole }>();

const hashOf = (text: string): string => createHash('sha256').update(text).digest('base64');

function keep(key: string, hash: string): void {
  if (ranOut.size >= MOST_KEPT) ranOut.delete(ranOut.keys().next().value ?? '');
  ranOut.set(key, hash);
}

/** Read a text in what the whole look has left; `cutShort` when that was less than any one text may have. */
function withinWhole<T>(text: string, read: (text: string) => T): { result: Read<T>; cutShort: boolean } {
  const whole = share ? undefined : unreadHere.getStore()?.whole;
  if (!whole) return { result: bounded(text.length, () => read(text)), cutShort: false };
  if (whole.left <= 0) return { result: { read: false }, cutShort: true };
  const cutShort = whole.left < READ_MS;
  const started = performance.now();
  const result = bounded(text.length, () => read(text), Math.min(READ_MS, whole.left));
  whole.left -= performance.now() - started;
  return { result, cutShort };
}

/**
 * What a project's text gives, or `otherwise` when it takes too long to go through: then `name` is among what
 * `notingUnread` tells of. One that ran out isn't gone through again for the same thing (`what`) while it says the same.
 */
export function goThrough<T, U = T>(
  name: string,
  what: string,
  text: string,
  read: (text: string) => T,
  otherwise: U,
): T | U {
  const key = `${what}\0${name}`;
  const before = ranOut.get(key);
  if (before === undefined || before !== hashOf(text)) {
    const { result, cutShort } = withinWhole(text, read);
    if (result.read) {
      ranOut.delete(key);
      return result.value;
    }
    if (!cutShort) keep(key, hashOf(text));
  }
  noteUnread(name);
  return otherwise;
}

/** Say that something wasn't read, as `goThrough` does of a file. */
export const noteUnread = (name: string): void => void unreadHere.getStore()?.names.add(name);

/**
 * Run some reading, and tell the names of the texts that took too long: each by itself, or once all of them had
 * `WHOLE_MS`. One inside another has what that one has left.
 */
export async function notingUnread<T>(run: () => Promise<T>): Promise<{ value: T; unread: string[] }> {
  const names = new Set<string>();
  const outer = unreadHere.getStore();
  const value = await unreadHere.run({ names, whole: outer?.whole ?? { left: WHOLE_MS } }, run);
  for (const name of names) outer?.names.add(name);
  return { value, unread: [...names] };
}

const MOST_NAMED = 3;

/** What the detection notes say of the files that took too long; null when none did. */
export function unreadNote(names: string[]): string | null {
  if (!names.length) return null;
  const more = names.length - MOST_NAMED;
  const listed = names.slice(0, MOST_NAMED).join(', ') + (more > 0 ? ` and ${more} more` : '');
  return `Couldn't read ${listed}: going through ${names.length > 1 ? 'them takes' : 'it takes'} too long, so nothing was taken from ${names.length > 1 ? 'them' : 'it'}.`;
}

/**
 * At most one run at a time, and one waiting: whoever asks during a run shares the one that starts after it, so what
 * they are told was read after they asked, and asking often multiplies nothing.
 */
export function oneAtATime<T>(run: () => Promise<T>): () => Promise<T> {
  let going: Promise<unknown> | null = null;
  let next: Promise<T> | null = null;
  const start = (): Promise<T> => {
    next = null;
    const made = run();
    const done: Promise<unknown> = made
      .catch(() => {})
      .then(() => {
        if (going === done) going = null;
      });
    going = done;
    return made;
  };
  return () => {
    if (!going) return start();
    next ??= going.then(start);
    return next;
  };
}

/** How often each character of a file may be gone over by a component's reader, and what the smallest may have. */
const COMPONENT_AGAIN = 20;
const COMPONENT_LEAST = 100_000;
/** What asking costs by itself, so that many small steps count too. */
const STEP = 16;

/**
 * The same for a reader that goes on with what it has when it runs out (the component readers): it is asked, and never
 * throws. Characters, for each file by its length, and time for them all.
 */
export class ReadBudget {
  private left = COMPONENT_LEAST;
  private out = false;
  private readonly until: number;

  constructor(
    ms = READ_MS,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.until = now() + ms;
  }

  /** Begin on a file of this length; false when there is no time for another. */
  file(length: number): boolean {
    this.left = length * COMPONENT_AGAIN + COMPONENT_LEAST;
    this.out = this.now() > this.until;
    return !this.out;
  }

  /** Take what going over so many characters costs; false once the file's share or the time has run out. */
  spend(chars: number): boolean {
    this.left -= chars + STEP;
    if (this.left < 0 || this.now() > this.until) this.out = true;
    return !this.out;
  }

  /** The file begun last was not gone over to its end. */
  get ranOut(): boolean {
    return this.out;
  }
}

const FILE_MS = 500;

/**
 * The same for a search through many files (`direct/sourceSearch.ts`), by the clock for each: looking at a place costs
 * what is round it, so each is asked for first.
 */
export class Meter {
  private until = 0;

  constructor(
    private readonly ms = FILE_MS,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.start();
  }

  start(): void {
    this.until = this.now() + this.ms;
  }

  /** Before each place that is looked at. */
  readonly step = (): void => {
    if (this.now() > this.until) throw new TookTooLong();
  };
}

/** For a search with no such limit. */
export const NO_METER = (): void => {};
