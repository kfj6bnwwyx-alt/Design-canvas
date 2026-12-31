// The calls that put a class list together (`cn('p-4 flex', className)`, `clsx`, `cva`) and the attributes that bind one
// (`:class`, `class:list`), as far as they can be read with no parser (SPEC.md section 6b): the strings that are always
// among the classes, and the stretches where a class is given by a condition or worked out. Pure.

import { NO_METER } from '../readBudget.ts';
import { type PlacedClass, placedClasses } from './classLiterals.ts';
import { pastBraces, pastString, tagRound } from './tags.ts';

/** A string that is a whole argument of a helper, with nothing worked out in it: always among the classes. */
export interface SureString {
  /** Where it starts, inside the quote. */
  start: number;
  classes: PlacedClass[];
}

/** One call, with the helpers called in it; or an attribute's value that is no call. */
export interface ClassCall {
  /** Where it starts: the helper's name. */
  at: number;
  sure: SureString[];
  /** The stretches where a class is given by a condition, or worked out: from, and up to. */
  unsure: [number, number][];
  /** The tag it is on, when it is the value of its class attribute; undefined when it is anywhere else. */
  tag?: string | null;
}

/** The longest call read. One that goes on isn't, and its strings are then strings like any other. */
const MAX_CALL = 20_000;
/** The deepest helper in a helper read. */
const MAX_DEPTH = 5;

/** Each of their arguments is classes; `cva`'s first is, and the rest of it and all of `tv`'s say when. */
const HELPERS = 'cn|clsx|cx|classNames|classnames|twMerge|twJoin|cva|tv';
const CALL = new RegExp(`(?<![\\w$.])(${HELPERS})\\s*\\(`, 'y');
const CALLS = new RegExp(CALL.source, 'g');
/** `on && cn(…)`, `on ? cn(…) : cn(…)`. A `:` is taken for a condition's, though it may be an object's. */
const ON_CONDITION = /(?:\?|&&|\|\||:)\s*$/;

const CLASS_NAME = ':class|v-bind:class|\\[class\\]|\\[ngClass\\]|class:list';
/** A class attribute whose value starts where this ends. */
const VALUE_OF = new RegExp(`(?<=[\\s"'\`}/])(?:class|className|${CLASS_NAME})\\s*=\\s*["'{]\\s*$`);
const BOUND = new RegExp(`(?<=[\\s"'\`}/])(?:${CLASS_NAME})\\s*=\\s*(?=["'{])`, 'g');

/** Just past a comment that starts at `at`, or `at` when none does. One that isn't closed before `end` hides the rest. */
function pastComment(text: string, at: number, end: number): number {
  const close = text.startsWith('/*', at) ? '*/' : text.startsWith('//', at) ? '\n' : null;
  if (!close) return at;
  const found = text.slice(at + 2, end).indexOf(close);
  return found < 0 ? end : at + 2 + found + (close === '*/' ? 2 : 0);
}

/** Just past the spaces and comments that start at `at`. */
function pastBlank(text: string, at: number, end: number): number {
  const space = /\s*/y;
  let past = at;
  while (past < end) {
    space.lastIndex = past;
    space.exec(text);
    past = pastComment(text, space.lastIndex, end);
    if (past === space.lastIndex) break;
  }
  return Math.min(end, past);
}

interface Args {
  args: [number, number][];
  /** Just past the closing bracket. */
  end: number;
}

/** Just past whatever starts at `at`: a string, a comment, or one character. */
function pastPiece(text: string, at: number, end: number): number {
  if (`"'\``.includes(text[at])) return pastString(text, at, end);
  if (text[at] === '/') return Math.max(pastBlank(text, at, end), at + 1);
  return at + 1;
}

/** The arguments of the call whose bracket opens just before `from`; null when it doesn't close. */
function argsFrom(text: string, from: number): Args | null {
  const end = Math.min(text.length, from + MAX_CALL);
  const args: [number, number][] = [];
  let start = from;
  let depth = 0;
  for (let at = from; at < end; at = pastPiece(text, at, end)) {
    const ch = text[at];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch) && --depth < 0) return { args: [...args, [start, at]], end: at + 1 };
    else if (ch === ',' && depth === 0) {
      args.push([start, at]);
      start = at + 1;
    }
  }
  return null;
}

/** The string an argument is, whole and with nothing worked out in it, or null. */
function wholeString(text: string, start: number, end: number): SureString | null {
  if (!`"'\``.includes(text[start])) return null;
  const past = pastString(text, start, end);
  const value = text.slice(start + 1, past - 1);
  if (past > end || pastBlank(text, past, end) !== end || value.includes('\\') || value.includes('${')) return null;
  return { start: start + 1, classes: placedClasses(value, start + 1) };
}

/** Read one argument into what the call comes to: a string, a helper's call, or something worked out. */
function readArg(text: string, [from, end]: [number, number], into: ClassCall, depth: number): void {
  const start = pastBlank(text, from, end);
  if (start === end) return;
  const string = wholeString(text, start, end);
  if (string) {
    into.sure.push(string);
    return;
  }
  const inner = depth < MAX_DEPTH ? callAt(text, start) : null;
  if (inner && pastBlank(text, inner.end, end) === end) readArgs(text, inner, into, depth + 1);
  else into.unsure.push([start, end]);
}

interface Call extends Args {
  name: string;
}

function callAt(text: string, at: number): Call | null {
  CALL.lastIndex = at;
  const m = CALL.exec(text);
  const args = m && argsFrom(text, at + m[0].length);
  return m && args ? { name: m[1], ...args } : null;
}

function readArgs(text: string, { name, args }: Call, into: ClassCall, depth = 0): void {
  const always = { cva: 1, tv: 0 }[name] ?? args.length;
  for (const arg of args.slice(0, always)) readArg(text, arg, into, depth);
  into.unsure.push(...args.slice(always));
}

/** The tag a value is on when it starts at `at` and is all of its class attribute; undefined when it isn't one's. */
function tagOfValue(text: string, at: number): string | null | undefined {
  const from = Math.max(0, at - 80);
  const m = VALUE_OF.exec(text.slice(from, at));
  return m ? (tagRound(text, from + m.index)?.name ?? null) : undefined;
}

/** The helpers' calls in a text, those inside another being part of it. */
function helperCalls(text: string, step: () => void): ClassCall[] {
  const found: ClassCall[] = [];
  let past = 0;
  for (const { index: at } of text.matchAll(CALLS)) {
    if (at < past) continue;
    step();
    const call = callAt(text, at);
    // What one that goes on may hold isn't gone through again for each call in it.
    past = call?.end ?? at + MAX_CALL;
    if (!call) continue;
    const read: ClassCall = { at, sure: [], unsure: [], tag: tagOfValue(text, at) };
    if (ON_CONDITION.test(text.slice(Math.max(0, at - 40), at))) read.unsure.push([at, past]);
    else readArgs(text, call, read);
    found.push(read);
  }
  return found;
}

/** The values bound to a class attribute that aren't one helper's call. */
function boundValues(text: string, calls: ClassCall[], step: () => void): ClassCall[] {
  const called = new Set(calls.filter((c) => c.tag !== undefined).map((c) => c.at));
  const found: ClassCall[] = [];
  let past = 0;
  for (const m of text.matchAll(BOUND)) {
    if (m.index < past) continue;
    step();
    const open = m.index + m[0].length;
    const limit = Math.min(text.length, open + MAX_CALL);
    const end = text[open] === '{' ? pastBraces(text, open, limit) : pastString(text, open, limit);
    const at = open + 1 + text.slice(open + 1, open + 80).search(/\S|$/);
    past = Math.min(end, limit);
    if (end > limit || called.has(at)) continue;
    found.push({ at, sure: [], unsure: [[at, end - 1]], tag: tagRound(text, m.index)?.name ?? null });
  }
  return found;
}

/** Everything in a text that puts a class list together. */
export function classCalls(text: string, step = NO_METER): ClassCall[] {
  const calls = helperCalls(text, step);
  return [...calls, ...boundValues(text, calls, step)];
}
