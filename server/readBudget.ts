// What reading a project's text may take. A clone's files are untrusted and the server is one thread, so whatever goes
// through one takes a budget from here: steps, by the text's length, so that a file is read or not whatever machine it
// is on and whatever else that is doing. A read that runs out ends as *not read*, is named in the detection notes, and
// isn't tried again until the file changes. A regular expression can't be stopped part way, so each one given project
// text must also be one that never goes back over it (`textScan.ts` has the pieces for that; `hostileText.test.ts` holds
// every reader to it). Behind the steps is the processor's own time, far past what they take, for one that isn't.

import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

/** What ended a read: its steps, the time behind them, or the stack, in text nested too deep. */
export type RanOutOf = 'steps' | 'clock' | 'depth';

/** What is thrown when a text has had its share: nothing said of it so far stands. */
export class TookTooLong extends Error {
  constructor(readonly by: RanOutOf = 'steps') {
    super('It takes too long to go through.');
  }
}

/** How often each character of a text may be gone over, and the steps the smallest may have. */
const AGAIN = 40;
const LEAST = 500_000;
/** Steps between looks at the clock. */
const LOOK_EVERY = 20_000;

/** How much of the processor's time one read may have, in ms: some ten times what the steps of the longest take. */
export const READ_MS = 20_000;

/** The time this thread has been worked for, in ms, or the process where Node can't say (before 23.9): no wait counts. */
function cpuNow(): number {
  const { user, system } = process.threadCpuUsage?.() ?? process.cpuUsage();
  return (user + system) / 1000;
}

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
  if (cpuNow() > share.until) throw new TookTooLong('clock');
}

export type Read<T> = { read: true; value: T } | { read: false; by: RanOutOf };

/** Run a read, its running out being an answer. */
export function attempt<T>(read: () => T): Read<T> {
  try {
    return { read: true, value: read() };
  } catch (error) {
    if (error instanceof TookTooLong) return { read: false, by: error.by };
    if (error instanceof RangeError) return { read: false, by: 'depth' };
    throw error;
  }
}

/** Run a read with so many steps, and tell how many it took. */
function within<T>(steps: number, read: () => T, ms = READ_MS): { result: Read<T>; took: number } {
  const own: Share = { left: steps, toLook: LOOK_EVERY, until: cpuNow() + ms };
  share = own;
  try {
    const result = attempt(read);
    return { result, took: steps - Math.max(0, own.left) };
  } finally {
    share = null;
  }
}

/** Run a read with so many steps. One inside another goes on from that one's share. */
export const boundedTo = <T>(steps: number, read: () => T): Read<T> =>
  share ? { read: true, value: read() } : within(steps, read).result;

/** A share that several reads take from in turn, whatever else goes on between them: once it is gone, all run out. */
export function sharedShare(steps: number): <T>(read: () => T) => Read<T> {
  let left = steps;
  return (read) => {
    if (share) return { read: true, value: read() };
    const { result, took } = within(left, read);
    left = result.read ? left - took : 0;
    return result;
  };
}

/** The steps a text this long may take. */
export const stepsFor = (length: number) => length * AGAIN + LEAST;

/** Run a read with the share of a text this long. */
export const bounded = <T>(length: number, read: () => T): Read<T> => boundedTo(stepsFor(length), read);

/** What an ordinary file takes, by its length, with twice over to spare: it always has this much. */
const OWN = 4;
const OWN_LEAST = 5000;
/** What one look at a project has for all its files past that: many that each take more than their own add up. */
export const SPARE = 20_000_000;
/** The same of the processor's time, in ms. */
const WHOLE_MS = 30_000;

/** The most of both together, for a project of more text than any real one: 45 MB of stylesheets take under half. */
export const WHOLE = 150_000_000;

/** What one look has left. */
interface Whole {
  steps: number;
  spare: number;
  ms: number;
}

const unreadHere = new AsyncLocalStorage<{ names: Set<string>; whole: Whole }>();

/** The texts that ran out of steps, by what they were read for and their name: what each held, and how many it had. */
const ranOut = new Map<string, { hash: string; had: number }>();
const MOST_KEPT = 500;

const hashOf = (text: string): string => createHash('sha256').update(text).digest('base64');

function keep(key: string, hash: string, had: number): void {
  if (ranOut.size >= MOST_KEPT) ranOut.delete(ranOut.keys().next().value ?? '');
  ranOut.set(key, { hash, had });
}

/** Go through a text with what it may have in this look, unless it is known to take more. */
function goneThrough<T>(key: string, text: string, read: (text: string) => T): Read<T> {
  const whole = unreadHere.getStore()?.whole ?? { steps: Infinity, spare: Infinity, ms: Infinity };
  const own = text.length * OWN + OWN_LEAST;
  const steps = Math.min(stepsFor(text.length), own + whole.spare, whole.steps);
  if (steps <= 0) return { read: false, by: 'steps' };
  const before = ranOut.get(key);
  if (before && steps <= before.had && before.hash === hashOf(text)) {
    // It counts as it did, so that the files after it have what they had, and the next look says what this one does.
    whole.steps -= steps;
    whole.spare -= Math.max(0, steps - own);
    return { read: false, by: 'steps' };
  }
  if (whole.ms <= 0) return { read: false, by: 'clock' };
  const started = cpuNow();
  const { result, took } = within(steps, () => read(text), Math.min(READ_MS, whole.ms));
  whole.ms -= cpuNow() - started;
  whole.steps -= took;
  whole.spare -= Math.max(0, took - own);
  if (result.read) ranOut.delete(key);
  else if (result.by === 'steps') keep(key, hashOf(text), steps);
  return result;
}

/**
 * What a project's text gives, or `otherwise` when it takes too long to go through: then `name` is among what
 * `notingUnread` tells of. One that ran out isn't gone through again for the same thing (`what`) while it says the
 * same; one the clock gave up is, at the next look.
 */
export function goThrough<T, U = T>(
  name: string,
  what: string,
  text: string,
  read: (text: string) => T,
  otherwise: U,
): T | U {
  const result = share ? { read: true as const, value: read(text) } : goneThrough(`${what}\0${name}`, text, read);
  if (result.read) return result.value;
  noteUnread(name);
  return otherwise;
}

/** Say that something wasn't read, as `goThrough` does of a file. */
export const noteUnread = (name: string): void => void unreadHere.getStore()?.names.add(name);

/**
 * Run some reading, and tell the names of the texts that took too long: each by itself, or once all of them had
 * what a look may have. One inside another has what that one has left.
 */
export async function notingUnread<T>(run: () => Promise<T>): Promise<{ value: T; unread: string[] }> {
  const names = new Set<string>();
  const outer = unreadHere.getStore();
  const value = await unreadHere.run(
    { names, whole: outer?.whole ?? { steps: WHOLE, spare: SPARE, ms: WHOLE_MS } },
    run,
  );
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

/** Between two files the canvas answers what waits. */
export const letOthersIn = (): Promise<void> => new Promise((done) => setImmediate(done));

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
/** What an ordinary file takes, which it always has, and what all of a list's files have past that. */
const COMPONENT_OWN = 8;
const COMPONENT_SPARE = 20_000_000;
/** What asking costs by itself, so that many small steps count too. */
const STEP = 16;
/** Askings between looks at the clock. */
const ASKED = 1000;

/** The processor's time as it was a little while ago: asking costs more than the step it is asked for. */
function cpuNowAndThen(): () => number {
  let [last, toLook] = [0, 0];
  return () => {
    if (toLook-- <= 0) [last, toLook] = [cpuNow(), ASKED];
    return last;
  };
}

/**
 * The same for a reader that goes on with what it has when it runs out (the component readers): it is asked, and never
 * throws. Characters, for each file by its length and for them all, with time behind them.
 */
export class ReadBudget {
  private left = COMPONENT_LEAST;
  private own = 0;
  private spare = COMPONENT_SPARE;
  private out = false;
  private readonly until: number;

  constructor(
    ms = READ_MS,
    private readonly now: () => number = cpuNowAndThen(),
  ) {
    this.until = now() + ms;
  }

  /** Begin on a file of this length; false when there is no time for another. */
  file(length: number): boolean {
    this.left = length * COMPONENT_AGAIN + COMPONENT_LEAST;
    this.own = length * COMPONENT_OWN + OWN_LEAST;
    this.out = this.now() > this.until;
    return !this.out;
  }

  /** Take what going over so many characters costs; false once the file's share or the time has run out. */
  spend(chars: number): boolean {
    this.left -= chars + STEP;
    this.own -= chars + STEP;
    if (this.left < 0 || !this.hasSpare() || this.now() > this.until) this.out = true;
    return !this.out;
  }

  /** Whether what is past the file's own can be taken from what all of them have. */
  private hasSpare(): boolean {
    if (this.own >= 0) return true;
    const enough = this.spare + this.own >= 0;
    this.spare = Math.max(0, this.spare + this.own);
    this.own = 0;
    return enough;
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
