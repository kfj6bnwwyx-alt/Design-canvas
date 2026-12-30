// What a route is given to show, read as text and never run: one component by itself, which is then a page, or
// something with more to it (a guard round one, a condition), where any of what it names may be.

import { unitEnd } from '../detect/jsLiteral.ts';
import type { SourceCode } from './sourceCode.ts';

/** Components by the names a file has for them, and files by what an import calls them. */
export interface Named {
  names: string[];
  specifiers: string[];
}

export type RouteValue =
  | { kind: 'one'; shown: Named }
  | { kind: 'among'; shown: Named }
  /** It shows something that is named somewhere else. */
  | { kind: 'unread' }
  /** It shows nothing of the project's by name: markup written there, or a value that is no component. */
  | { kind: 'nothing' };

export interface RouteShown {
  value: RouteValue;
  /** Nothing is shown inside it, so it is no layout. */
  alone: boolean;
  /** Its path, as written. */
  address: string | null;
}

/** The most of a value that is looked through. One that goes on is unread. */
const MAX_VALUE = 5000;

const TAG = /^\s*\(?\s*<([A-Z][\w$]*(?:\.[\w$]+)?)(?=[\s/>])/;
const NAME = /^\s*([A-Z][\w$]*(?:\.[\w$]+)?)\s*(?:,|$)/;
/** `import('./Late')`, by itself, in an arrow or in `lazy(…)`. */
const LATE =
  /^\s*(?:(?:[\w$]+\.)?(?:lazy|defineAsyncComponent)\s*\(\s*)?(?:async\s*)?(?:\(\s*\)\s*=>\s*)?import\s*\(\s*(["'`])[^"'`]*["'`]\s*\)\s*\)?\s*(?:,|$)/;
const NAMES = /(?<![\w$.])[A-Z][\w$]*(?:\.[\w$]+)?/g;
/** Markup of the route's own, a string, a number or a word that can't be a component. */
const NOTHING = /^\s*(?:\(?\s*<|["'`\d]|(?:true|false|null|undefined)\b|$)/;
const IMPORTS = /(?<![\w$.])import\s*\(\s*["'`]/g;

/** Just past a tag whose attributes start at `at`, when it closes itself, so has nothing inside; else null. */
function pastClosed(code: string, at: number): number | null {
  let i = at;
  while (i < code.length && code[i] !== '>') {
    if (code.startsWith('/>', i)) return i + 2;
    i = code[i] === '{' ? unitEnd(code, i) : i + 1;
  }
  return null;
}

/** The one component a value is, by itself. */
function oneIn(source: SourceCode, value: string, from: number): Named | null {
  const name = NAME.exec(value);
  if (name) return { names: [name[1]], specifiers: [] };
  const late = LATE.exec(value);
  if (late) return { names: [], specifiers: [source.string(from + late[0].indexOf(late[1]))] };
  const tag = TAG.exec(value);
  const end = tag && pastClosed(value, tag[0].length);
  return tag && end && /^\s*\)?\s*(?:,|$)/.test(value.slice(end)) ? { names: [tag[1]], specifiers: [] } : null;
}

/** What the code from `from` to `to` gives a route to show. */
export function shownValue(source: SourceCode, from: number, to: number): RouteValue {
  if (to - from > MAX_VALUE) return { kind: 'unread' };
  const value = source.code.slice(from, to);
  const one = oneIn(source, value, from);
  if (one) return { kind: 'one', shown: one };
  const names = [...new Set(Array.from(value.matchAll(NAMES), (m) => m[0]))];
  const specifiers = Array.from(value.matchAll(IMPORTS), (m) => source.string(from + m.index + m[0].length - 1));
  if (names.length || specifiers.length) return { kind: 'among', shown: { names, specifiers } };
  return { kind: NOTHING.test(value) ? 'nothing' : 'unread' };
}
