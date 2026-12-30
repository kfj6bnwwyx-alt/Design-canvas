// Looking at the places a component was put in once Claude's run is over (movedCheck.ts says what came of it): when
// the code has been still, each page is made to have it, and read until it looks as it did or has had its time. A page
// that can't be made to have the new code isn't read: what it shows says nothing of the change.

import { isObject, str } from '../shared/guards.ts';
import { COMPONENT_NAME, isMatchList, type MatchRead, type MatchRef } from '../shared/makeComponent.ts';
import type { TakenOut } from '../shared/similar.ts';
import { isStill, type Moved, movedOnBoard } from './movedCheck.ts';

/** How the places looked as the form was sent, kept for the tab until the run is over. */
export interface MadeLook {
  /** `MakeRequest.key`. */
  key: string;
  name: string;
  sentAt: number;
  /** Every match the request has, whether or not a screen gave a look of it. */
  asked: TakenOut[];
  screens: { frameId: string; matches: MatchRead[] }[];
}

type Read = (frameId: string, refs: MatchRef[]) => Promise<(MatchRead | null)[] | null>;

export interface CheckDoors {
  now: () => number;
  read: Read;
  /** Whether the screen is still on the board. */
  has: (frameId: string) => boolean;
  /** When the project's code last changed, as far as has been heard. */
  lastChange: () => number | null;
  /** Whether the screen's page loaded, or took a hot update, after a change to the code. */
  hasCode: (frameId: string, changedAt: number) => boolean;
  /** Bring a screen at rest back, and resolve once its page is live. */
  wake: (frameId: string) => Promise<void>;
  /** Ask the pages what they have taken, for `hasCode`. */
  refresh: (frameIds: string[]) => Promise<void>;
  inUse: (frameId: string) => boolean;
  reload: (frameId: string) => void;
}

/** How long the code must be still before pages are looked at, in ms: the last file may be heard of after the run. */
const STILL = 1500;
/** How long it is waited for to be: something may write files for as long as it runs. */
const STILL_FOR = 20_000;
/** How long a page is given to take the code by itself, to load again when it hasn't, and then to come to rest. */
const TAKE_FOR = 3000;
const RELOAD_FOR = 8000;
const LOOK_FOR = 8000;
const EVERY = 500;
/** How often it starts over for code that changed while it looked. */
const TRIES = 3;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Read what each screen has of the matches it had, leaving out a screen that doesn't answer and a match that's gone. */
export async function lookAt(plan: { frameId: string; refs: MatchRef[] }[], read: Read): Promise<MadeLook['screens']> {
  const all = await Promise.all(
    plan.map(async ({ frameId, refs }) => ({
      frameId,
      matches: ((await read(frameId, refs)) ?? []).filter((m) => m !== null),
    })),
  );
  return all.filter((s) => s.matches.length > 0);
}

/** When the code last changed after the request was sent, once it has been still; null for no change. */
async function settled(sentAt: number, { lastChange, now }: CheckDoors): Promise<number | null> {
  const until = now() + STILL_FOR;
  // A run that writes for long is over by now: this only waits for its last files.
  await sleep(STILL);
  for (let at = lastChange(); at !== null && now() - at < STILL && now() < until; at = lastChange()) await sleep(EVERY);
  const at = lastChange();
  return at !== null && at >= sentAt ? at : null;
}

/** The screens that have the code by the time given, asked now and then. */
async function taken(frameIds: string[], changedAt: number, ms: number, doors: CheckDoors): Promise<string[]> {
  const until = doors.now() + ms;
  for (;;) {
    await doors.refresh(frameIds);
    const have = frameIds.filter((id) => doors.hasCode(id, changedAt));
    if (have.length === frameIds.length || doors.now() >= until) return have;
    await sleep(EVERY);
  }
}

/** The screens whose page has the code: woken, waited for, or loaded again where nobody is using it. */
async function current(look: MadeLook, changedAt: number, doors: CheckDoors): Promise<ReadonlySet<string>> {
  const here = look.screens.map((s) => s.frameId).filter(doors.has);
  if (!here.length) return new Set();
  await Promise.all(here.map(doors.wake));
  const have = await taken(here, changedAt, TAKE_FOR, doors);
  const stale = here.filter((id) => !have.includes(id) && !doors.inUse(id));
  if (!stale.length) return new Set(have);
  for (const id of stale) doors.reload(id);
  return new Set([...have, ...(await taken(stale, changedAt, RELOAD_FOR, doors))]);
}

async function readAll(look: MadeLook, live: ReadonlySet<string>, doors: CheckDoors): Promise<Moved> {
  const looks = await Promise.all(
    look.screens.map(async ({ frameId, matches }) => ({
      frameId,
      before: matches,
      after: live.has(frameId) && doors.has(frameId) ? await doors.read(frameId, matches) : null,
    })),
  );
  return movedOnBoard(looks, look.asked);
}

/** Read until everything is as it was, twice running, or the time is up: a page draws in steps. */
async function lookUntilStill(look: MadeLook, live: ReadonlySet<string>, doors: CheckDoors): Promise<Moved> {
  const until = doors.now() + (live.size ? LOOK_FOR : 0);
  let wasStill = false;
  for (;;) {
    const got = await readAll(look, live, doors);
    const still = isStill(got);
    if ((still && wasStill) || doors.now() >= until) return got;
    wasStill = still;
    await sleep(EVERY);
  }
}

/** What moved, or null when the code hasn't changed since the request, so that there is nothing to compare. */
export async function checkMoved(look: MadeLook, doors: CheckDoors): Promise<Moved | null> {
  for (let left = TRIES; ; left--) {
    const changedAt = await settled(look.sentAt, doors);
    if (changedAt === null) return null;
    const got = await lookUntilStill(look, await current(look, changedAt, doors), doors);
    if (doors.lastChange() === changedAt) return got;
    // What was read is of code that has changed since, and will again.
    if (left <= 1) return readAll(look, new Set(), doors);
  }
}

const isTaken = (v: unknown): v is TakenOut => isObject(v) && str(v.page) && str(v.selector);
const isScreen = (v: unknown): boolean =>
  isObject(v) && str(v.frameId) && isMatchList(v.matches) && !(v.matches as unknown[]).includes(null);

const isLook = (v: unknown): v is MadeLook =>
  isObject(v) &&
  str(v.key) &&
  str(v.name) &&
  COMPONENT_NAME.test(v.name) &&
  typeof v.sentAt === 'number' &&
  Array.isArray(v.asked) &&
  v.asked.every(isTaken) &&
  Array.isArray(v.screens) &&
  v.screens.every(isScreen);

/** The looks kept in the tab's storage. */
export function parseLooks(stored: string | null | undefined): MadeLook[] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    return Array.isArray(list) ? list.filter(isLook) : [];
  } catch {
    return [];
  }
}
