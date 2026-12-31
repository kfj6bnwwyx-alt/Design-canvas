// Which edits are nothing but class swaps (SPEC.md section 6b, "Direct class swaps"): each change takes one named class
// of the element to another of the same utility under the same variant, so putting it in source needs no judgement.
// Everything else is Claude's. Pure, and asked by the shell and again by the server.

import { type Change, type Edit, isTokenEdit } from './edit.ts';

/** The longest class either side of a swap may be. */
const MAX_CLASS = 80;

/**
 * A class a swap may take out or put in: nothing in it can close a quote, open an expression or a tag, or hold a space.
 * The guard on source files (server/sourceFile.ts) goes by this too, so no other text is ever written.
 */
export const CLASS_TOKEN = new RegExp(`^[A-Za-z0-9_:./%!@-]{1,${MAX_CLASS}}$`);

/** One class for another. */
export interface ClassSwap {
  from: string;
  to: string;
}

/** Why a change, or an edit, isn't a direct swap, in words that go after "Not a direct swap: ". */
export const NOT_A_SWAP = {
  token: 'it changes a design token, not an element',
  framework: 'the project has no class framework the canvas knows',
  value: 'no class of the element sets the value today, so one would have to be added',
  repeated: 'the element has the class more than once',
  present: 'the element already has the new class',
  severalClasses: 'it takes more than one class',
  arbitrary: 'the new value has no named class',
  offScale: 'the new value is off the scale',
  charset: 'a class has characters the canvas does not write',
  variant: 'the two classes apply at different widths or states',
  utility: 'the two classes do not set the same thing, so what to keep has to be decided',
  clash: 'two of its changes touch the same class',
  oneOnly: 'it is kept to this one, and writing the class in the component would change every one',
} as const;
export type NotASwap = keyof typeof NOT_A_SWAP;

const listOf = (classes: string): string[] => classes.split(/\s+/).filter(Boolean);

/** `md:hover:` of `md:hover:p-2`. A bracket, where a `:` can also be, never gets this far. */
const variantOf = (cls: string): string => cls.slice(0, cls.lastIndexOf(':') + 1);

/** Utilities whose second part says which sides or part they set: `gap-x-2` to `gap-4` is no plain swap. */
const PARTS =
  /^(?:(?:gap|overflow|space)-[xy]|rounded-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee|top|end|bottom|start)|(?:bg|text)-opacity)(?=-|$)/;

/** What a class sets, by its name: `pt` of `md:pt-4` and `-pt-4`, `gap-x` of `gap-x-2`, `rounded` of `rounded`. */
function utilityOf(cls: string): string {
  const base = cls.slice(variantOf(cls).length).replace(/^!|!$/g, '').replace(/^-/, '');
  const part = PARTS.exec(base)?.[0];
  if (part) return part;
  const first = base.split('-')[0];
  return first === 'border' || first === 'shadow' ? borderOrShadow(base) : first;
}

/**
 * `border-` and `shadow-` begin classes of several jobs (width, side, colour, style; size, colour), so only a width of
 * all sides and a named size are one utility each; any other class is its own, and never swapped for another.
 */
function borderOrShadow(base: string): string {
  if (/^border(-\d+)?$/.test(base)) return 'border-width';
  return /^shadow(-(2xs|xs|sm|md|lg|xl|2xl|inner|none))?$/.test(base) ? 'shadow-size' : base;
}

const isImportant = (cls: string): boolean => /(?:^|:)!|!$/.test(cls);

/** Whether two classes are of one utility, under one variant, and as important as each other. */
export function sameUtility(a: string, b: string): boolean {
  return variantOf(a) === variantOf(b) && utilityOf(a) === utilityOf(b) && isImportant(a) === isImportant(b);
}

/** `text-sm/6` sets the line height too, so taking it to `text-lg` would lose that. */
const setsLineHeightToo = ({ prop, from }: Change): boolean => prop === 'font-size' && from.includes('/');

/** Why the class a change starts from can't be swapped out of the element's classes. */
function whyNotFrom({ from, to }: Change, list: string[]): NotASwap | null {
  const times = list.filter((c) => c === from).length;
  if (times === 0) return 'value';
  if (times > 1) return 'repeated';
  return list.includes(to) ? 'present' : null;
}

/** Why the two classes of a change aren't one swap, whatever the element has. */
function whyNotPair(change: Change): NotASwap | null {
  const { from, to, media } = change;
  if (!CLASS_TOKEN.test(from) || !CLASS_TOKEN.test(to)) return 'charset';
  if (variantOf(from) !== variantOf(to)) return 'variant';
  // Bootstrap has no class for one device's range: both sides are CSS values there, though `row` is a class too.
  if (media !== undefined && !variantOf(to)) return 'variant';
  return sameUtility(from, to) && !setsLineHeightToo(change) ? null : 'utility';
}

/** The swap a change is, for an element with these classes, or why it isn't one. */
export function swapOf(change: Change, classes: string): { swap: ClassSwap } | { refused: NotASwap } {
  const { from, to } = change;
  if (change.offScale) return { refused: 'offScale' };
  if (/\s/.test(from) || /\s/.test(to)) return { refused: 'severalClasses' };
  if (/[[\]()]/.test(to)) return { refused: 'arbitrary' };
  const refused = whyNotFrom(change, listOf(classes)) ?? whyNotPair(change);
  return refused ? { refused } : { swap: { from, to } };
}

/** The swaps an edit is made of, or why it is Claude's: one change that isn't a swap makes the whole edit so. */
export function swapsOf(edit: Edit): { swaps: ClassSwap[] } | { refused: NotASwap } {
  if (isTokenEdit(edit)) return { refused: 'token' };
  // With no framework a change is in CSS values, and `inline` is one as well as a class someone may have.
  if (edit.css === 'none') return { refused: 'framework' };
  // An edit kept to this one instance is for Claude to write where it is used.
  if (edit.componentReach?.reach === 'one') return { refused: 'oneOnly' };
  const swaps: ClassSwap[] = [];
  for (const change of edit.changes) {
    const answer = swapOf(change, edit.element.classes);
    if ('refused' in answer) return answer;
    swaps.push(answer.swap);
  }
  const touched = swaps.flatMap(({ from, to }) => [from, to]);
  return new Set(touched).size === touched.length ? { swaps } : { refused: 'clash' };
}

/** Why the one place an edit's classes are written wasn't found with certainty, in words that go after "Not found: ". */
export const NOT_PLACED = {
  none: 'no class list in the source is written out as the element has it',
  several: 'more than one place could be what gives the element its classes',
  conditional: 'the source gives the class by a condition, or works it out',
  tooMuch: 'there is more source than can be searched, so another place could be missed',
  unread: 'a file or folder could not be read, so another place could be missed',
  link: 'the project links to a folder or file outside it that was not searched',
  notList: "the classes are in a string that isn't written as an attribute of a tag",
  part: "the class is in a string that may be only a part of the element's list",
  split: 'the classes to change are not all written in the one place',
  comment: 'the one place looks to be in a comment',
  tag: 'the one place is on another kind of tag than the element',
  outside: 'the one place is in a folder outside the project',
  generated: 'the one place is in a file that looks generated',
  file: "the one place is in a file the canvas doesn't write",
  everyElsewhere: 'it is for every one, and the one place is outside the component, so only some would change',
} as const;
export type NotPlaced = keyof typeof NOT_PLACED;

/** Why a swap whose place is known wasn't written, or put back, in words that go after "Not written: ". */
export const NOT_WRITTEN = {
  working: 'an agent is working from the board, and may be changing the same file',
  pending: 'the edit was sent to Claude and is waiting for it',
  changed: 'the file changed since the canvas looked at it',
  refused: 'the file could not be written',
  unknown: 'the canvas has written nothing for this edit since it started',
} as const;
export type NotWritten = keyof typeof NOT_WRITTEN;

/** How the note of an edit the canvas wrote starts, and what it adds to why one failed that it then put back, or couldn't. */
export const WRITTEN_NOTE = 'Written by the canvas: ';
export const PUT_BACK_NOTE = 'Put back by the canvas: ';
export const NOT_PUT_BACK = 'Still in the source, not put back: ';

/** Where an edit's classes are written, and what is swapped there. */
export interface SwapPlace {
  /** Relative to the project. */
  file: string;
  line: number;
  swaps: ClassSwap[];
}

/** Why the canvas didn't do what was asked. */
export interface SwapRefusal {
  refused: {
    reason: NotASwap | NotPlaced | NotWritten;
    why: string;
    /** How many places may give the element its class list, as far as was searched. */
    count: number;
  };
}

/** What the canvas answers when asked where an edit's classes are written, to write it there, and to put that back. */
export type DirectAnswer = { found: SwapPlace } | SwapRefusal;
export type DirectWrite = { written: SwapPlace } | SwapRefusal;
export type DirectPutBack = { putBack: SwapPlace } | SwapRefusal;
