// Sass read as text, never compiled: the `$name: value` statements of a project's `.scss` and `.sass` files in the
// order they are written, and what `@use … with (…)` configures a module with.

import { spend } from '../readBudget.ts';
import { nextOf } from '../textScan.ts';

export interface Assignment {
  name: string;
  value: string;
}

/** The text without its block comments. One that never ends is left: a file cut off there still says what it says. */
function withoutBlocks(sass: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = sass.indexOf('/*', at);
    const end = start < 0 ? -1 : sass.indexOf('*/', start + 2);
    if (end < 0) return out + sass.slice(at);
    out += sass.slice(at, start);
    at = end + 2;
  }
}

/** Block comments, and `//` comments (a `//` after a colon, as in a URL, isn't one), taken out. */
const withoutComments = (sass: string) => withoutBlocks(sass).replace(/(^|[\s;,(])\/\/.*$/gm, '$1');

/** The text of the parenthesis group that opens at `open`, and nothing past its close; the rest of the text if it never closes. */
export function group(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    depth += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0;
    if (depth === 0) {
      spend(i - open);
      return text.slice(open + 1, i);
    }
  }
  spend(text.length - open);
  return text.slice(open + 1);
}

/** The pieces of a list between its top-level commas: a value like `rgb(1, 2, 3)` stays whole. */
export function topLevelItems(list: string): string[] {
  spend(list.length);
  const items: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    depth += list[i] === '(' ? 1 : list[i] === ')' ? -1 : 0;
    if (list[i] === ',' && depth === 0) {
      items.push(list.slice(from, i));
      from = i + 1;
    }
  }
  return [...items, list.slice(from)];
}

/** A statement's value, flags and the space inside it settled: `1.25rem !default` is `1.25rem`. */
const settle = (value: string) =>
  value
    .replace(/\s+/g, ' ')
    .replace(/ ?!(default|global)\b/g, '')
    .trim();

/** Where the statement that began at `from` ends: a `;`, or a newline outside any parentheses (the indented syntax has no `;`). */
function statementEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth <= 0 && (c === ';' || c === '\n')) return i;
  }
  return text.length;
}

/** The `@use … with (…)` configurations, as variables, and the text with them blanked so they aren't read twice. */
function configurations(sass: string): { rest: string; items: Assignment[] } {
  const items: Assignment[] = [];
  let rest = '';
  let at = 0;
  const configured = nextOf(sass, /\bwith\s*\(/g);
  const ended = nextOf(sass, /;/g);
  const use = /@use\s+/g;
  for (let m = use.exec(sass); m; m = use.exec(sass)) {
    const found = configured(use.lastIndex);
    if (found >= ended(use.lastIndex)) continue;
    const open = sass.indexOf('(', found);
    const inside = group(sass, open);
    for (const item of topLevelItems(inside)) {
      const pair = /^\s*\$([\w-]+)\s*:([\s\S]*)$/.exec(item);
      if (pair) items.push({ name: pair[1], value: settle(pair[2]) });
    }
    rest += sass.slice(at, m.index);
    at = open + inside.length + 2;
    use.lastIndex = at;
  }
  return { rest: rest + sass.slice(at), items };
}

/** What a file sets: its `$name: value` statements at the start of a line, in order, and what it configures modules with. */
export interface Statements {
  found: Assignment[];
  items: Assignment[];
}

export function statements(source: string): Statements {
  const { rest, items } = configurations(withoutComments(source));
  const found: Assignment[] = [];
  const start = /^[ \t]*\$([\w-]+)[ \t]*:/gm;
  for (let m = start.exec(rest); m; m = start.exec(rest)) {
    const end = statementEnd(rest, start.lastIndex);
    found.push({ name: m[1], value: settle(rest.slice(start.lastIndex, end)) });
    start.lastIndex = end;
  }
  return { found, items };
}

/**
 * Every statement of some files, in the order written; what a module is configured with comes last, as it wins over
 * what the module sets itself.
 */
export const together = (files: Statements[]): Assignment[] => [
  ...files.flatMap((f) => f.found),
  ...files.flatMap((f) => f.items),
];

export const assignments = (source: string): Assignment[] => together([statements(source)]);
