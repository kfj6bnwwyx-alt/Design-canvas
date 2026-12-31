// Looking at the places a component was put in once Claude's run is over (movedCheck.ts says what came of it): when
// the code has been still, each page is made to have it, two at a time, and read until it looks as it did or has had
// its time. A page that can't be made to have the new code isn't read: what it shows says nothing of the change.

import { isObject, str } from '../shared/guards.ts';
import { isComponentName, isMatchList, type MatchRead, type MatchRef } from '../shared/makeComponent.ts';
import type { TakenOut } from '../shared/similar.ts';
import { inTurns } from './inTurns.ts';
import { isSettled, type Looked, type Moved, moved, movedOnBoard, type Why } from './movedCheck.ts';

/** A screen's matches as they were. */
interface ScreenLook {
  frameId: string;
  /** How big the screen was: at another size its page is laid out otherwise. */
  size: string;
  matches: MatchRead[];
  /** The code had changed before these could be read again, so they aren't how it looked before. */
  late?: true;
}

/** How the places looked as the form was sent, kept for the tab until what came of it is told. */
export interface MadeLook {
  /** `MakeRequest.key`. */
  key: string;
  name: string;
  /** When they were measured: a change to the code since then may be the run's. */
  sentAt: number;
  /** Every match the request has, whether or not a screen gave a look of it. */
  asked: TakenOut[];
  screens: ScreenLook[];
  /** The run waited behind another, which may have changed the places. */
  waited?: true;
  /** There was no room in the tab for how they looked, so `screens` is empty since it loaded again. */
  unkept?: true;
}

type Read = (frameId: string, refs: MatchRef[]) => Promise<(MatchRead | null)[] | null>;

export interface CheckDoors {
  now: () => number;
  read: Read;
  /** How big a screen is, or null when it's no longer on the board. */
  sizeOf: (frameId: string) => string | null;
  /** Whether changes to the project's code are heard of, and show here. */
  hears: () => 'yes' | 'no' | 'deployed';
  /** When the project's code last changed, as far as has been heard. */
  lastChange: () => number | null;
  changedBetween: (since: number, until: number) => boolean;
  /** Whether the project has a component of this name; null when that can't be told. */
  isMade: (name: string) => Promise<boolean | null>;
  /** Whether the screen's page loaded, or took a hot update, after a change to the code. */
  hasCode: (frameId: string, changedAt: number) => boolean;
  /** Bring a screen at rest back, and resolve once its page is live. */
  wake: (frameId: string) => Promise<void>;
  /** Ask the pages what they have taken, for `hasCode`. */
  refresh: (frameIds: string[]) => Promise<void>;
  inUse: (frameId: string) => boolean;
  reload: (frameId: string) => void;
}

/** How many screens are woken, loaded again and read at once. */
const AT_ONCE = 2;
/** How long the code must be still before pages are looked at, in ms: the last file may be heard of after the run. */
export const STILL = 1500;
/** How long it is waited for to be: something may write files for as long as it runs. */
const STILL_FOR = 20_000;
/** How long a page is given to take the code by itself, to load again when it hasn't, and then to come to rest. */
const TAKE_FOR = 3000;
const RELOAD_FOR = 8000;
export const LOOK_FOR = 8000;
export const EVERY = 500;
/** How often it starts over for code that changed while it looked. */
export const TRIES = 3;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Read what each screen has of the matches it had, leaving out a screen that doesn't answer and a match that's gone. */
export async function lookAt(
  plan: { frameId: string; refs: MatchRef[] }[],
  { read, sizeOf }: Pick<CheckDoors, 'read' | 'sizeOf'>,
): Promise<ScreenLook[]> {
  const all = await inTurns(plan, AT_ONCE, async ({ frameId, refs }) => ({
    frameId,
    size: sizeOf(frameId) ?? '',
    matches: ((await read(frameId, refs)) ?? []).filter((m) => m !== null),
  }));
  return all.filter((s) => s.matches.length > 0);
}

/** When the code last changed after the places were measured, once it has been still; null for no change. */
export async function settled(sentAt: number, { lastChange, now }: CheckDoors): Promise<number | null> {
  const until = now() + STILL_FOR;
  // A run that writes for long is over by now: this only waits for its last files.
  await sleep(STILL);
  for (let at = lastChange(); at !== null && now() - at < STILL && now() < until; at = lastChange()) await sleep(EVERY);
  const at = lastChange();
  return at !== null && at >= sentAt ? at : null;
}

/** Whether the screen has the code by the time given, asked now and then. */
async function takes(frameId: string, changedAt: number, ms: number, doors: CheckDoors): Promise<boolean> {
  const until = doors.now() + ms;
  for (;;) {
    await doors.refresh([frameId]);
    if (doors.hasCode(frameId, changedAt)) return true;
    if (doors.now() >= until) return false;
    await sleep(EVERY);
  }
}

/** Make a screen's page have the code: woken, waited for, or loaded again where nobody is using it. Why not, or null. */
export async function bringUpToDate(frameId: string, changedAt: number, doors: CheckDoors): Promise<Why | null> {
  if (doors.sizeOf(frameId) === null) return 'offBoard';
  await doors.wake(frameId);
  if (await takes(frameId, changedAt, TAKE_FOR, doors)) return null;
  if (doors.inUse(frameId)) return 'inUse';
  doors.reload(frameId);
  return (await takes(frameId, changedAt, RELOAD_FOR, doors)) ? null : 'oldCode';
}

/** What a screen has now, or why that says nothing. */
async function readOne({ frameId, size, matches }: ScreenLook, doors: CheckDoors): Promise<Looked['after']> {
  const got = await doors.read(frameId, matches);
  // Asked after the answer: it may have been changed meanwhile.
  const now = doors.sizeOf(frameId);
  if (now === null) return 'offBoard';
  return now === size ? (got ?? 'silent') : 'resized';
}

/** Read a screen until everything is as it was, twice running, or the time is up: a page draws in steps. */
async function readUntilStill(screen: ScreenLook, changedAt: number, doors: CheckDoors): Promise<Looked['after']> {
  if (screen.late) return 'late';
  const stale = await bringUpToDate(screen.frameId, changedAt, doors);
  if (stale) return stale;
  const until = doors.now() + LOOK_FOR;
  let wasStill = false;
  for (;;) {
    const after = await readOne(screen, doors);
    const isStill = isSettled(moved(screen.matches, after));
    const isOver = after === 'offBoard' || after === 'resized' || doors.lastChange() !== changedAt;
    if (isOver || (isStill && wasStill) || doors.now() >= until) return after;
    wasStill = isStill;
    await sleep(EVERY);
  }
}

/** What moved, or null when the code hasn't changed since the request, so that there is nothing to compare. */
export async function checkMoved(look: MadeLook, doors: CheckDoors): Promise<Moved | null> {
  for (let left = TRIES; ; left--) {
    const changedAt = await settled(look.sentAt, doors);
    if (changedAt === null) return null;
    // Something is still writing: nothing read now would be of the code there is in the end.
    const isBusy = doors.now() - changedAt < STILL;
    const read = async (screen: ScreenLook): Promise<Looked> => ({
      frameId: screen.frameId,
      before: screen.matches,
      after: left <= 0 || isBusy ? 'changing' : await readUntilStill(screen, changedAt, doors),
    });
    const looks = await inTurns(look.screens, AT_ONCE, read);
    if (left <= 0 || isBusy || doors.lastChange() === changedAt)
      return movedOnBoard(looks, look.asked, look.unkept && 'unkept');
  }
}

/** What is told of a component Claude was asked to make, or to use. */
export type Found =
  /** No change to the code would be heard of here, or show. */
  | { is: 'unheard' | 'deployed' }
  | { is: 'unchanged' }
  /** `made`: whether there is a component of the name now; null when that can't be told. */
  | { is: 'moved'; moved: Moved; made: boolean | null };

export async function findOut(look: MadeLook, doors: CheckDoors): Promise<Found> {
  const hears = doors.hears();
  if (hears !== 'yes') return { is: hears === 'deployed' ? 'deployed' : 'unheard' };
  const got = await checkMoved(look, doors);
  return got ? { is: 'moved', moved: got, made: await doors.isMade(look.name) } : { is: 'unchanged' };
}

/** How the places looked before isn't known: the code changed before they could be measured again. */
const tooLate = (look: MadeLook): MadeLook => ({
  ...look,
  screens: look.screens.map((s) => ({ ...s, late: true })),
});

async function measureAgain(screen: ScreenLook, changedAt: number, doors: CheckDoors): Promise<ScreenLook> {
  const stale = await bringUpToDate(screen.frameId, changedAt, doors);
  const [now] = stale ? [] : await lookAt([{ frameId: screen.frameId, refs: screen.matches }], doors);
  return now ?? { ...screen, late: true };
}

/**
 * The look of a request that waited behind other work, as its run starts. What that work changed isn't this run's, so
 * the places are measured again once their pages have it. `sawStart`: this tab heard it start just now; one that
 * didn't can't tell what changed before from what changed after.
 */
export async function startOver(
  { waited: _, ...look }: MadeLook,
  doors: CheckDoors,
  sawStart: boolean,
): Promise<MadeLook> {
  const started = doors.now();
  if (!sawStart) return (doors.lastChange() ?? 0) >= look.sentAt ? tooLate(look) : look;
  // The last of the other work may only be heard of now.
  await sleep(STILL);
  if (!doors.changedBetween(look.sentAt, started)) return look;
  const changedAt = doors.lastChange() ?? 0;
  if (changedAt > started) return tooLate(look);
  const screens = await inTurns(look.screens, AT_ONCE, (screen) => measureAgain(screen, changedAt, doors));
  const again = { ...look, screens, sentAt: started };
  return doors.lastChange() === changedAt ? again : tooLate(again);
}

const isTaken = (v: unknown): v is TakenOut => isObject(v) && str(v.page) && str(v.selector);
const isFlag = (v: unknown): boolean => v === undefined || v === true;
const isScreen = (v: unknown): boolean =>
  isObject(v) &&
  str(v.frameId) &&
  typeof v.size === 'string' &&
  isFlag(v.late) &&
  isMatchList(v.matches) &&
  (v.matches as (MatchRead | null)[]).every((m) => m?.look);

const isLook = (v: unknown): v is MadeLook =>
  isObject(v) &&
  str(v.key) &&
  isComponentName(v.name) &&
  typeof v.sentAt === 'number' &&
  isFlag(v.waited) &&
  isFlag(v.unkept) &&
  Array.isArray(v.asked) &&
  v.asked.every(isTaken) &&
  Array.isArray(v.screens) &&
  v.screens.every(isScreen);

/** Keep them in the tab's storage. Where there's no room for how they looked, what was asked is kept without it. */
export function keepLooks(key: string, looks: MadeLook[]): void {
  const put = (what: MadeLook[]): boolean => {
    try {
      if (what.length) sessionStorage.setItem(key, JSON.stringify(what));
      else sessionStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  };
  // Refused even that, they are kept for this load of the tab only.
  if (!put(looks)) put(looks.map((look) => ({ ...look, screens: [], unkept: true })));
}

/** The looks kept in the tab's storage. */
export function parseLooks(stored: string | null | undefined): MadeLook[] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    return Array.isArray(list) ? list.filter(isLook) : [];
  } catch {
    return [];
  }
}
