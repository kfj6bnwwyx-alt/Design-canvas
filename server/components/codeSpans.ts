// Splitting stretches of source code (with its strings and comments blanked, sourceCode.ts) at the marks that are
// outside every bracket. What a type or an argument list is made of is found this way, never by a pattern that has to
// know how deep it is.

export type Span = [from: number, to: number];

const OPEN = '([{';
const CLOSE = ')]}';
const WORD = /[\w$\]]/;

/** How deeper or shallower the character at `at` takes the text. `<` counts only after a name, as a generic's does. */
function step(code: string, at: number): number {
  const c = code[at];
  if (OPEN.includes(c)) return 1;
  if (CLOSE.includes(c)) return -1;
  if (c === '<') return WORD.test(code[at - 1] ?? '') ? 1 : 0;
  return c === '>' && code[at - 1] !== '=' ? -1 : 0;
}

/** Whether a line break at `at` ends a member: not when what is on either side of it goes on. */
function breaks(code: string, from: number, at: number): boolean {
  let [before, after] = [at - 1, at];
  // The code has no long blanks (sourceCode.ts).
  while (before >= from && /\s/.test(code[before])) before--;
  while (after < code.length && /\s/.test(code[after])) after++;
  if (before < from || '|&:=,({[<?'.includes(code[before])) return false;
  return after >= code.length || !'|&=:?.)]}>,'.includes(code[after]);
}

/** The stretches between the marks of `seps` found outside all brackets; with `lines`, a line break may be one. */
export function splitTop(code: string, [from, to]: Span, seps: string, lines = false): Span[] {
  const found: Span[] = [];
  let depth = 0;
  let start = from;
  for (let at = from; at < to; at++) {
    depth = Math.max(0, depth + step(code, at));
    if (depth) continue;
    if (seps.includes(code[at]) || (lines && code[at] === '\n' && breaks(code, start, at))) {
      found.push([start, at]);
      start = at + 1;
    }
  }
  found.push([start, to]);
  return found.filter((span) => code.slice(...span).trim() !== '');
}

/** A span without the blanks at its ends. */
export function trimmed(code: string, [from, to]: Span): Span {
  let [a, b] = [from, to];
  while (a < b && /\s/.test(code[a])) a++;
  while (b > a && /\s/.test(code[b - 1])) b--;
  return [a, b];
}

/** Where a statement that starts at `from` ends: at a `;`, or a line break nothing goes on over. */
export function statementSpan(code: string, from: number): Span {
  let depth = 0;
  for (let at = from; at < code.length; at++) {
    depth += step(code, at);
    if (depth < 0 || (!depth && code[at] === ';')) return [from, at];
    if (!depth && code[at] === '\n' && breaks(code, from, at)) return [from, at];
  }
  return [from, code.length];
}

/** What follows the `=` a stretch has outside all brackets, or null when it has none. An arrow's is not one. */
export function afterEquals(code: string, [from, to]: Span): Span | null {
  let depth = 0;
  for (let at = from; at < to; at++) {
    depth = Math.max(0, depth + step(code, at));
    if (!depth && code[at] === '=' && code[at + 1] !== '>') return trimmed(code, [at + 1, to]);
  }
  return null;
}

/** What comes before the `=` a stretch has outside all brackets: a parameter's type without its default. */
export function beforeEquals(code: string, span: Span): Span {
  const after = splitTop(code, span, '=')[0];
  if (!after || after[1] === span[1] || code[after[1] + 1] === '>') return trimmed(code, span);
  return trimmed(code, after);
}

/** Just past the `<…>` that opens at `at`, or -1 when it doesn't close before `to`. */
export function pastAngles(code: string, at: number, to: number): number {
  let depth = 0;
  for (let i = at; i < to; i++) {
    if (code[i] === '<') depth++;
    else if (code[i] === '>' && code[i - 1] !== '=' && --depth === 0) return i + 1;
  }
  return -1;
}
