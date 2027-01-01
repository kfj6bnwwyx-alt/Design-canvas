// The class lists written out in a file's text: the whole value of `class="…"`, `className="…"`, `className={'…'}` or
// `` className={`…`} ``, whatever the framework (SPEC.md section 6b). No parser: a list with anything worked out in it
// (`${`, `{{`, `<%`, `{%`), and every other way to give a class (`:class`, `[class.x]`, `class:list`), is none. Pure.

import { NO_METER } from '../readBudget.ts';
import { isCommented, tagRound } from './tags.ts';

/** One class of a list, as the page has it, and where it starts in the text. */
export interface PlacedClass {
  name: string;
  offset: number;
}

/** A class list written out as an attribute's whole value. */
export interface ClassLiteral {
  attribute: 'class' | 'className';
  /** Where the attribute's name starts, and where its list does, inside the quote. */
  at: number;
  start: number;
  classes: PlacedClass[];
}

/**
 * Each quote closes at its next own kind, so this never goes back over what it read. What comes before the name is what
 * can end another attribute: that leaves out `:class`, `data-class`, `[class]` and `rootClassName`.
 */
const ATTRIBUTE =
  /(?<=[\s"'`}/])(class|className)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)\s*\})/dg;
/** The groups of a value in braces, which is a script's string and can hold escapes. */
const IN_BRACES = [4, 5, 6];

/** What says a value is worked out in part: an expression's or a template's marks, in any language. */
export const WORKED_OUT = /[{}]|<%|%>|<\?|\?>/;

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/** `[&amp;>svg]:p-2` is `[&>svg]:p-2` on the page. */
export const decoded = (name: string) => name.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);

export const placedClasses = (value: string, start: number): PlacedClass[] =>
  [...value.matchAll(/\S+/g)].map((m) => ({ name: decoded(m[0]), offset: start + m.index }));

/** The class lists written out in a text. */
export function classLiterals(text: string): ClassLiteral[] {
  const found: ClassLiteral[] = [];
  for (const m of text.matchAll(ATTRIBUTE)) {
    const group = [2, 3, 4, 5, 6].find((n) => m[n] !== undefined);
    const start = group && m.indices?.[group]?.[0];
    if (!group || start === undefined) continue;
    const value = m[group];
    if (WORKED_OUT.test(value) || (IN_BRACES.includes(group) && value.includes('\\'))) continue;
    found.push({
      attribute: m[1] as ClassLiteral['attribute'],
      at: m.index,
      start,
      classes: placedClasses(value, start),
    });
  }
  return found;
}

/** Whether two class lists hold the same classes, in any order. */
export function sameClasses(a: Iterable<string>, b: Iterable<string>): boolean {
  const [x, y] = [new Set(a), new Set(b)];
  return x.size === y.size && [...x].every((name) => y.has(name));
}

/** The longest stretch a quoted list is looked for in, either side of one of its classes. */
export const MAX_LIST = 4000;

/** Where the quoted string round `at` starts that holds exactly these classes, or null. */
function stringRound(text: string, at: number, classes: string[]): number | null {
  const from = Math.max(0, at - MAX_LIST);
  const before = text.slice(from, at);
  const after = text.slice(at, at + MAX_LIST);
  for (const quote of ['"', "'", '`']) {
    const open = before.lastIndexOf(quote);
    const close = after.indexOf(quote);
    if (open < 0 || close < 0) continue;
    const list = (before.slice(open + 1) + after.slice(0, close)).split(/\s+/).filter(Boolean);
    if (sameClasses(list.map(decoded), classes)) return from + open + 1;
  }
  return null;
}

/**
 * Where the quoted strings start that hold exactly these classes, `known` being one of them: attributes' values, and any
 * other string (`cn('card p-4', className)`, `const card = 'card p-4'`), which may be what the page shows as well.
 */
export function stringsOf(text: string, classes: string[], known: string, step = NO_METER): number[] {
  const starts = new Set<number>();
  for (let at = text.indexOf(known); at >= 0; at = text.indexOf(known, at + known.length)) {
    step();
    const start = stringRound(text, at, classes);
    if (start !== null) starts.add(start);
  }
  return [...starts];
}

/** The tag a class list is on, and whether it is in a comment. */
export const placeOf = (text: string, { at }: ClassLiteral): { tag: string | null; commented: boolean } => ({
  tag: tagRound(text, at)?.name ?? null,
  commented: isCommented(text, at),
});

/** The line an offset is on, from 1. */
export const lineOf = (text: string, offset: number): number => text.slice(0, offset).split(/\r\n|\r|\n/).length;
