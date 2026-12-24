// The class lists written out in a file's text: the whole value of `class="…"`, `className="…"`, `className={'…'}` or
// `` className={`…`} ``, whatever the framework (SPEC.md section 6b). No parser: a list with anything worked out in it
// (`${`, `{{`, `<%`, `{%`), and every other way to give a class (`:class`, `[class.x]`, `class:list`), is none. Pure.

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
const WORKED_OUT = /[{}]|<%|%>|<\?|\?>/;

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/** `[&amp;>svg]:p-2` is `[&>svg]:p-2` on the page. */
const decoded = (name: string) => name.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);

const placedClasses = (value: string, start: number): PlacedClass[] =>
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
const MAX_LIST = 4000;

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
export function stringsOf(text: string, classes: string[], known: string): number[] {
  const starts = new Set<number>();
  for (let at = text.indexOf(known); at >= 0; at = text.indexOf(known, at + known.length)) {
    const start = stringRound(text, at, classes);
    if (start !== null) starts.add(start);
  }
  return [...starts];
}

/** The longest tag, and comment, looked back through, and the most `<` tried as the tag's start. */
const MAX_BACK = 20_000;
const MAX_OPENINGS = 50;

/** The end of the string that starts at `i`: just past its closing quote. */
function pastString(text: string, i: number, end: number): number {
  let at = i + 1;
  while (at < end && text[at] !== text[i]) at += text[at] === '\\' ? 2 : 1;
  return at + 1;
}

/** The end of the braces that open at `i`, whatever is in them. */
function pastBraces(text: string, i: number, end: number): number {
  let depth = 0;
  let at = i;
  while (at < end) {
    const ch = text[at];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth === 0) return at + 1;
    at = `"'\``.includes(ch) ? pastString(text, at, end) : at + 1;
  }
  return end + 1;
}

/** Whether the attributes that start at `from` go on, one after another, to one that starts at `to`. */
function reaches(text: string, from: number, to: number): boolean {
  let at = from;
  while (at < to) {
    const ch = text[at];
    // The tag ended, or this is no tag: a comparison in a script, or a type.
    if ('<>;,&|+'.includes(ch)) return false;
    if (ch === '{') at = pastBraces(text, at, to);
    else at = ch === '"' || ch === "'" ? pastString(text, at, to) : at + 1;
  }
  return at === to;
}

/** The name of the tag an attribute that starts at `at` is on, or null if it can't be told to be on one. */
function tagOf(text: string, at: number): string | null {
  const start = Math.max(0, at - MAX_BACK);
  const before = text.slice(start, at);
  let open = before.lastIndexOf('<');
  for (let n = 0; open >= 0 && n < MAX_OPENINGS; n++) {
    const name = /^<([A-Za-z][\w.:-]*)/.exec(before.slice(open, open + 200));
    if (name && reaches(before, open + name[0].length, before.length)) return name[1];
    open = open > 0 ? before.lastIndexOf('<', open - 1) : -1;
  }
  return null;
}

/** Whether `at` looks to be in a comment. `accept="image/*"` before it makes it look so too, which only refuses more. */
function isCommented(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - MAX_BACK), at);
  const line = before.slice(before.lastIndexOf('\n') + 1);
  return (
    before.lastIndexOf('<!--') > before.lastIndexOf('-->') ||
    before.lastIndexOf('/*') > before.lastIndexOf('*/') ||
    /^\s*\/\//.test(line)
  );
}

/** The tag a class list is on, and whether it is in a comment. */
export const placeOf = (text: string, { at }: ClassLiteral): { tag: string | null; commented: boolean } => ({
  tag: tagOf(text, at),
  commented: isCommented(text, at),
});

/** The line an offset is on, from 1. */
export const lineOf = (text: string, offset: number): number => text.slice(0, offset).split(/\r\n|\r|\n/).length;
