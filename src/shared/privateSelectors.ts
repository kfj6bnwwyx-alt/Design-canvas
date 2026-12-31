// What a project leaves out of its last-seen snapshots without changing a page (SPEC.md, "Last-seen snapshots"):
// `.canvas/private.json`, `{ "selectors": [".account-name", "#balance"] }`. What matches is written as what a page marks
// private itself is (src/inspector/pagePrivate.ts). A setting that can't be read whole is a problem, never an empty
// one: nothing is kept until it's put right, or what it was meant to leave out would be kept.

import { isObject } from './guards.ts';
import { isBalanced } from './tokens.ts';

/** The file, in the project's `.canvas/`. Shared through git, as the board is. */
export const PRIVATE_FILE = 'private.json';
export const MAX_PRIVATE_SELECTORS = 50;
export const MAX_PRIVATE_SELECTOR = 200;

export interface PrivateSetting {
  selectors: string[];
  /** Why the setting can't be used, as a sentence for the person; null when it can. */
  problem: string | null;
}

/** What ends or opens a rule or a comment, or a backslash at the end, which would reach into what is written after it. */
const UNSAFE = /[{};<]|\/\*|\\$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: a selector with one in it isn't one a person typed
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Text that may be a selector, to be tried by a browser: bounded, and whole by itself. */
export const isPrivateSelector = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= MAX_PRIVATE_SELECTOR &&
  !UNSAFE.test(v) &&
  !CONTROL.test(v) &&
  isBalanced(v);

/** A list of them from a message or a file, or null for anything else. */
export function parsePrivateSelectors(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > MAX_PRIVATE_SELECTORS || !v.every(isPrivateSelector)) return null;
  return [...new Set(v.map((s) => s.trim()))];
}

export const NO_PRIVATE_SETTING: PrivateSetting = { selectors: [], problem: null };

const NOT_KEPT = 'so no last-seen pages are kept, and what you pick on a page is given as blocks,';

const stopped = (why: string): PrivateSetting => ({
  selectors: [],
  problem: `.canvas/${PRIVATE_FILE} ${why}, ${NOT_KEPT} until it’s put right.`,
});

export const unreadableSetting = (): PrivateSetting => stopped('can’t be read');

/** A selector that can't be told from a page's markup, named. */
export const unfollowedSetting = (selector: string): PrivateSetting =>
  stopped(
    `has “${selector}”, which can’t be followed in a saved page (use a class, an id, an attribute or a place like :nth-child(2), with no more than a few steps)`,
  );

/** One that took too long on a page, named: what it says is fine, but not over a list as long as that page has. */
export const slowSetting = (selector: string): PrivateSetting =>
  stopped(
    `has “${selector}”, which took too long to look for in one of your pages (give what is private a class or an attribute and name that, or use fewer “~” and “:has()”)`,
  );

/** The selector a browser says isn't one, named. */
export const badSelectorProblem = (selector: string): string =>
  stopped(`has “${selector}”, which isn’t a selector`).problem as string;

/** The setting from the file's text; null is no file. */
export function parsePrivateSetting(text: string | null): PrivateSetting {
  if (text === null) return NO_PRIVATE_SETTING;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return stopped('isn’t JSON');
  }
  const list = isObject(body) ? body.selectors : undefined;
  if (!Array.isArray(list)) return stopped('has no list named “selectors”');
  if (list.length > MAX_PRIVATE_SELECTORS) return stopped(`has more than ${MAX_PRIVATE_SELECTORS} selectors`);
  const bad = list.find((s) => !isPrivateSelector(s));
  if (bad !== undefined) return stopped(`has “${String(bad).slice(0, 60)}”, which isn’t a selector`);
  return { selectors: parsePrivateSelectors(list) ?? [], problem: null };
}

/** What to say where a picture, or a published board, waits for the setting to be put right. */
export const nothingTaken = (problem: string): string =>
  problem.replace(NOT_KEPT, 'so nothing is copied out of a page');

/** What the project named when an element was written down, all of it left out there (`leavingOut` in the inspector). */
export interface RecordedUnder {
  leftOut?: string[];
}

/** That of a record, for one made from it; nothing where nothing was named. */
export const recordedUnder = ({ leftOut }: RecordedUnder): RecordedUnder => (leftOut?.length ? { leftOut } : {});

/** That from untrusted JSON: a list that isn't one says nothing, so what it is on is taken as private. */
export const parseRecordedUnder = (v: Record<string, unknown>): RecordedUnder =>
  recordedUnder({ leftOut: parsePrivateSelectors(v.leftOut) ?? undefined });

/** Absent, or a list of selectors. */
export const isRecordedUnder = (v: unknown): boolean => v === undefined || parsePrivateSelectors(v) !== null;

/** Whether a page written out leaving out `left` leaves out all that `wanted` names. */
export const coversPrivate = (left: readonly string[] | undefined, wanted: readonly string[]): boolean =>
  wanted.every((s) => left?.includes(s));
