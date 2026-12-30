// Source text with what is in its comments and strings blanked out, so that a reader can go by the code around them:
// the same length, the same line breaks, the quotes left in place. A `'` or `"` with no partner on its line is taken
// for text (an apostrophe in markup), since a string can't go over a line.

import { unitEnd } from '../detect/jsLiteral.ts';

const blank = (text: string): string => text.replace(/[^\n\r]/g, ' ');

/** Where the string that opens at `at` closes on its own line, or -1. */
function closingQuote(src: string, at: number): number {
  for (let i = at + 1; i < src.length && src[i] !== '\n'; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === src[at]) return i;
  }
  return -1;
}

/** A stretch to blank, and where to go on from. */
type Stretch = [from: number, to: number, next: number];

function comment(src: string, at: number): Stretch | null {
  // `https://` in markup is no comment.
  if ((src[at + 1] !== '/' && src[at + 1] !== '*') || src[at - 1] === ':') return null;
  const end = src[at + 1] === '/' ? src.indexOf('\n', at) : src.indexOf('*/', at + 2) + 2;
  const to = end < 2 ? src.length : end;
  return [at, to, to];
}

function quoted(src: string, at: number): Stretch | null {
  if (src[at] === '`') {
    const end = unitEnd(src, at);
    return src[end - 1] === '`' && end - at > 1 ? [at + 1, end - 1, end] : null;
  }
  const close = closingQuote(src, at);
  return close < 0 ? null : [at + 1, close, close + 1];
}

/** The stretch to blank that starts at `at`, or null when nothing starts there. */
function hidden(src: string, at: number): Stretch | null {
  const c = src[at];
  if (c === '/') return comment(src, at);
  return c === '"' || c === "'" || c === '`' ? quoted(src, at) : null;
}

export function maskSource(src: string): string {
  let out = '';
  let kept = 0;
  for (let at = 0; at < src.length; ) {
    const found = hidden(src, at);
    if (!found) {
      at++;
      continue;
    }
    const [from, to, next] = found;
    out += src.slice(kept, from) + blank(src.slice(from, to));
    kept = to;
    at = next;
  }
  return out + src.slice(kept);
}
