// Pieces for reading a project's text in one pass: a regular expression that runs on to a mark that isn't there is tried
// again from each place it could start, so a small file made of such starts takes minutes. These remember instead.

/**
 * Where the next match of `marks` (with the `g` flag) starts at or after a place, or the text's end. Asked in order, all
 * the answers together go over the text once.
 */
export function nextOf(text: string, marks: RegExp): (at: number) => number {
  const find = new RegExp(marks);
  let from = 0;
  let found = -1;
  return (at) => {
    if (at < from || at > found) {
      find.lastIndex = at;
      found = find.exec(text)?.index ?? text.length;
      from = at;
    }
    return found;
  };
}

/** Where `mark` was last written at or before a place, or -1. Asked in order, all together go over the text once. */
export function lastOf(text: string, mark: string): (at: number) => number {
  let last = -1;
  let next = text.indexOf(mark);
  return (at) => {
    while (next >= 0 && next <= at) {
      last = next;
      next = text.indexOf(mark, next + 1);
    }
    return last;
  };
}

/** The answer to the last question kept, for one asked again and again of the same place. */
export function remembered<T>(answer: (at: number) => T): (at: number) => T {
  let last: { at: number; value: T } | null = null;
  return (at) => {
    if (last?.at !== at) last = { at, value: answer(at) };
    return last.value;
  };
}

/** The matches of a pattern (with the `y` flag) at a place: the text of it, or null. */
export function stickyAt(text: string, pattern: RegExp): (at: number) => string | null {
  const sticky = new RegExp(pattern);
  return remembered((at) => {
    sticky.lastIndex = at;
    return sticky.exec(text)?.[0] ?? null;
  });
}

export interface Mark {
  char: string;
  index: number;
}

/** Where a string that starts at `at` stops, and whether that is at its closing quote. One of `lines` ends with its line. */
function stringEnd(css: string, at: number, lines: boolean): { end: number; closed: boolean } {
  const stops = /["'\\\n]/g;
  stops.lastIndex = at + 1;
  for (let m = stops.exec(css); m; m = stops.exec(css)) {
    if (m[0] === css[at]) return { end: m.index + 1, closed: true };
    const over = m[0] === '\\' && css[m.index + 1] === '\n';
    if (lines && (over || m[0] === '\n')) return { end: m.index, closed: false };
    if (m[0] === '\\') stops.lastIndex = m.index + 2;
  }
  return { end: css.length, closed: false };
}

/**
 * The braces of a stylesheet, and its semicolons, that are in no comment or string. A quote that never closes starts no
 * string; then no other of its kind does before the place its end was looked for up to.
 */
export function* cssMarks(css: string, from: number, lines: boolean): Generator<Mark> {
  const unclosed = new Map([
    ['"', -1],
    ["'", -1],
  ]);
  const marks = /["'{};]|\/\*/g;
  marks.lastIndex = from;
  for (let m = marks.exec(css); m; m = marks.exec(css)) {
    const { 0: char, index } = m;
    if (char === '/*') marks.lastIndex = commentEnd(css, index);
    else if (char !== '"' && char !== "'") yield { char, index };
    else if (index >= (unclosed.get(char) ?? -1)) {
      const { end, closed } = stringEnd(css, index, lines);
      if (closed) marks.lastIndex = end;
      else unclosed.set(char, end);
    }
  }
}

/** Just past the comment that starts at `at`, or the text's end. */
function commentEnd(text: string, at: number): number {
  const end = text.indexOf('*/', at + 2);
  return end < 0 ? text.length : end + 2;
}

const IMPORTANT = '!important';

/** The value without its `!important`, by the end of the text alone: a pattern for it is slow on a long run of spaces. */
export function unimportant(value: string): string {
  const text = value.trimEnd();
  return text.toLowerCase().endsWith(IMPORTANT) ? text.slice(0, -IMPORTANT.length).trimEnd() : text;
}
