// The parts of a `font` shorthand that are each one whole `var()`: `font: 600 var(--size)/var(--lh) var(--family)`.
// Which part is the size, line height, weight or family is told by where it stands; the page confirms it (usedTokens.ts).

import { tokenUse } from '../shared/tokens.ts';

/** The tokens a `font` value holds, each as the `var()` that was written. */
export interface FontParts {
  /** The whole value is one `var()`: a token for the whole font, which no longhand can be written from. */
  whole?: string;
  size?: string;
  lineHeight?: string;
  weight?: string;
  family?: string;
}

interface Scan {
  words: string[];
  word: string;
  depth: number;
  quote: string;
}

/** The word being read ends, and a `/` that ended it is a word of its own. */
function endWord(scan: Scan, slash: boolean): void {
  if (scan.word) scan.words.push(scan.word);
  if (slash) scan.words.push('/');
  scan.word = '';
}

/** One character on: inside a quote only the quote's end matters; outside, brackets nest and a space or `/` ends a word. */
function scanChar(scan: Scan, ch: string): void {
  if (scan.quote) {
    if (ch === scan.quote) scan.quote = '';
  } else if (ch === '"' || ch === "'") {
    scan.quote = ch;
  } else if (ch === '(' || ch === ')') {
    scan.depth += ch === '(' ? 1 : -1;
  } else if (scan.depth === 0 && (/\s/.test(ch) || ch === '/')) {
    endWord(scan, ch === '/');
    return;
  }
  scan.word += ch;
}

/** The words of a value apart at the spaces outside brackets and quotes, with a `/` outside them as a word of its own. */
export function fontWords(value: string): string[] {
  const scan: Scan = { words: [], word: '', depth: 0, quote: '' };
  for (const ch of value.trim()) scanChar(scan, ch);
  endWord(scan, false);
  return scan.depth === 0 && !scan.quote ? scan.words : [];
}

const LENGTH =
  /^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|pt|ex|ch|vw|vh)$|^(?:x{1,2}-small|small|medium|large|x{1,3}-large|smaller|larger)$/i;
const WEIGHT = /^(?:[1-9]00|normal|bold|bolder|lighter)$/i;

const isVar = (word: string | undefined): word is string => word !== undefined && tokenUse(word, true) !== null;

/** Where the size stands among the words before a `/`, or, with none, a literal length, else the one before the family. */
function sizeIndex(words: string[]): number {
  const slash = words.indexOf('/');
  if (slash > 0) return slash - 1;
  const literal = words.findIndex((w) => LENGTH.test(w));
  if (literal >= 0) return literal;
  return words.length >= 2 ? words.length - 2 : -1;
}

/** The tokens in a `font` value: each of its parts that is one whole `var()`, named by where it stands. */
export function fontParts(value: string): FontParts {
  const words = fontWords(value);
  if (words.length === 1 && isVar(words[0])) return { whole: words[0] };
  const at = sizeIndex(words);
  if (at < 0) return {};
  const out: FontParts = {};
  if (isVar(words[at])) out.size = words[at];
  if (words[at + 1] === '/' && isVar(words[at + 2])) out.lineHeight = words[at + 2];
  const family = words.slice(at + (words[at + 1] === '/' ? 3 : 1));
  if (family.length === 1 && isVar(family[0])) out.family = family[0];
  // A weight is the one `var()` before the size that no literal weight stands beside it: `italic 600 var(--w) …`.
  const before = words.slice(0, at);
  const weights = before.filter(isVar);
  if (weights.length === 1 && !before.some((w) => WEIGHT.test(w))) out.weight = weights[0];
  return out;
}
