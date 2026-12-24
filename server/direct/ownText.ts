// Whether an element's own text is what a tag in the source holds first: what tells apart places that give the same classes
// (SPEC.md section 6b). Pure.

import { WORKED_OUT } from './classLiterals.ts';

/**
 * The least that says which place it is: a phrase of two words. A label ("Save", "Read more") is what a component is
 * given or a loop goes through, so the one place it is written after a tag needn't be the one the page shows.
 */
const MIN_PHRASE = 12;
/** How much an edit keeps of a text, its last character then being an ellipsis (`TEXT_LIMIT` in the inspector). */
const CLIPPED = 120;
/** The longest text read after a tag. */
const MAX_READ = 2000;

/** Whether a text says which place it is, and is no template's. */
export const isPhrase = (text: string): boolean =>
  text.length >= MIN_PHRASE && /\S\s+\S/.test(text) && !WORKED_OUT.test(text);

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  copy: '©',
};
const ENTITY = /&(?:([a-z]+)|#(\d{1,6})|#x([\da-f]{1,5}));/gi;

/** The text as the page has it. An entity not known here is left as it is. */
const shown = (source: string): string =>
  source
    .replace(ENTITY, (whole, name, decimal, hex) => {
      if (name) return NAMED[name] ?? whole;
      return String.fromCodePoint(decimal ? Number(decimal) : Number.parseInt(hex, 16));
    })
    .replace(/\s+/g, ' ')
    .trim();

/** Whether a text that is all a tag holds, or how what it holds starts, is the element's. */
function isStartOf(said: string, whole: boolean, text: string): boolean {
  const clipped = text.length >= CLIPPED && text.endsWith('…');
  const known = clipped ? text.slice(0, -1) : text;
  if (clipped && said.startsWith(known)) return true;
  return whole ? said === text : isPhrase(said) && known.startsWith(said);
}

/**
 * Whether what starts at `from`, just past a tag, is an element's text, written out; null when that can't be told, for
 * an entity that isn't known. A text with a value in it isn't written out.
 */
export function startsWithText(source: string, from: number, text: string): boolean | null {
  const rest = source.slice(from, from + MAX_READ);
  const end = rest.search(/[<{]/);
  if (end < 0 || rest[end] === '{') return false;
  const said = shown(rest.slice(0, end));
  if (!said || WORKED_OUT.test(said)) return false;
  if (/&[a-z]+;/i.test(said)) return null;
  return isStartOf(said, rest[end + 1] === '/', text);
}
