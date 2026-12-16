// The `url()` values in CSS text, found the way a browser reads them (SPEC.md, "Last-seen snapshots"): quoted or not,
// with escapes, inside a data address that has commas and brackets in it, and never inside a comment or a string. Used
// to make the addresses in a stylesheet whole and to put a copy of what they point at in their place.

export interface CssUrl {
  /** Where `url(` starts and where its `)` ends, as offsets into the text. */
  start: number;
  end: number;
  /** The address, with its escapes undone. */
  url: string;
}

const HEX = /[0-9a-f]/i;
const SPACE = /[\t\n\f\r ]/;
const IDENT = /[\w\-\u0080-￿]/;

/** The character an escape at `at` (just after the backslash) stands for, and where the escape ends. */
function escapeAt(css: string, at: number): { text: string; next: number } {
  let end = at;
  while (end < css.length && end - at < 6 && HEX.test(css[end])) end++;
  if (end > at) {
    const code = Number.parseInt(css.slice(at, end), 16);
    const text = code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '�' : String.fromCodePoint(code);
    return { text, next: end < css.length && SPACE.test(css[end]) ? end + 1 : end };
  }
  if (css[at] === '\n') return { text: '', next: at + 1 };
  return { text: css[at] ?? '', next: at + 1 };
}

/** A string starting at the quote at `at`: its value and the offset after it; null if a newline ends it first. */
function stringAt(css: string, at: number): { value: string; next: number } | null {
  const quote = css[at];
  let value = '';
  let i = at + 1;
  while (i < css.length) {
    const c = css[i];
    if (c === quote) return { value, next: i + 1 };
    if (c === '\n') return null;
    if (c === '\\') {
      const e = escapeAt(css, i + 1);
      value += e.text;
      i = e.next;
    } else {
      value += c;
      i++;
    }
  }
  return null;
}

function skipSpace(css: string, at: number): number {
  let i = at;
  while (i < css.length && SPACE.test(css[i])) i++;
  return i;
}

/** An unquoted address starting at `at`: its value and the offset after it, ending at a `)` or a space. */
function bareAt(css: string, at: number): { value: string; next: number } | null {
  let value = '';
  let i = at;
  while (i < css.length) {
    const c = css[i];
    if (c === ')' || SPACE.test(c)) return { value, next: i };
    if (c === '"' || c === "'" || c === '(') return null;
    if (c === '\\') {
      const e = escapeAt(css, i + 1);
      value += e.text;
      i = e.next;
    } else {
      value += c;
      i++;
    }
  }
  return null;
}

/** The `url(...)` that starts at `at`, or null: `url("x" format())` and `url(a b)` are other things. */
function urlAt(css: string, at: number): CssUrl | null {
  const open = skipSpace(css, at + 4);
  const quoted = css[open] === '"' || css[open] === "'";
  const body = quoted ? stringAt(css, open) : bareAt(css, open);
  if (!body) return null;
  const close = skipSpace(css, body.next);
  return css[close] === ')' ? { start: at, end: close + 1, url: body.value } : null;
}

/** Past a comment or string at `at`, or `at` if there's neither. */
function skipOpaque(css: string, at: number): number {
  if (css.startsWith('/*', at)) {
    const end = css.indexOf('*/', at + 2);
    return end < 0 ? css.length : end + 2;
  }
  if (css[at] === '"' || css[at] === "'") return stringAt(css, at)?.next ?? at + 1;
  return at;
}

const startsUrl = (css: string, i: number) =>
  css.slice(i, i + 4).toLowerCase() === 'url(' && !(i > 0 && IDENT.test(css[i - 1]));

/** Every `url()` in the text, in order. */
export function cssUrls(css: string): CssUrl[] {
  const found: CssUrl[] = [];
  let i = 0;
  while (i < css.length) {
    const skipped = skipOpaque(css, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    const url = startsUrl(css, i) ? urlAt(css, i) : null;
    if (url) {
      found.push(url);
      i = url.end;
    } else {
      i++;
    }
  }
  return found;
}

/** An address as a quoted `url()`. */
export const cssUrlText = (url: string): string =>
  `url("${url.replace(/["\\\n]/g, (c) => (c === '\n' ? '\\a ' : `\\${c}`))}")`;

/** Text to put in the place of a whole `url(...)`, as it is. */
export class RawCss {
  constructor(readonly text: string) {}
}

/**
 * The text with each address `to` gives a replacement for put in its place, as `url("…")` for an address or as it is for
 * a `RawCss`; the rest are left exactly as they were.
 */
export function mapCssUrls(css: string, to: (url: string) => string | RawCss | null | undefined): string {
  let out = '';
  let from = 0;
  for (const found of cssUrls(css)) {
    const replacement = to(found.url);
    if (replacement === null || replacement === undefined) continue;
    out +=
      css.slice(from, found.start) + (typeof replacement === 'string' ? cssUrlText(replacement) : replacement.text);
    from = found.end;
  }
  return out + css.slice(from);
}
