// Text as Markdown that reads back as the same characters: what would start a mark, a link, raw HTML or an entity is
// escaped anywhere, and what would start a block (a heading, a list, a quote, a rule) is escaped at the start of a line.

import { isNamelessWww } from '../../shared/markdown.ts';

/** Where the text is going, which changes what has to be escaped. */
export type TextPlace = 'flow' | 'heading' | 'cell';

const ALWAYS = new Set(['\\', '`', '*', '~', '[', ']', '<']);

/**
 * What's never written (the editor takes them out as they come in, `cleanText.ts`; should one be there): the control
 * characters but tab and line end, and a form feed or a vertical tab, which is a space. NUL is read as U+FFFD, a carriage
 * return makes the file one edited as Markdown, and the rest change how an address next to them is read.
 */
export const writable = (text: string): string =>
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it takes out
  text.replace(/[\u000b\u000c]/g, ' ').replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\r]/g, '');

/** A byte-order mark, which the parser drops at the start of a text (each block is checked on its own). */
const BOM = String.fromCharCode(0xfeff);
const WORD = /[\p{L}\p{N}]/u;

/** An underscore only opens or closes emphasis next to something that isn't a letter or a digit. */
const underscoreSafe = (before: string | undefined, after: string | undefined) =>
  before !== undefined && after !== undefined && WORD.test(before) && WORD.test(after);

function escapeChar(text: string, i: number, place: TextPlace): string {
  const c = text[i] ?? '';
  if (ALWAYS.has(c)) return `\\${c}`;
  if (c === BOM) return '&#xFEFF;';
  if (c === '_' && !underscoreSafe(text[i - 1], text[i + 1])) return '\\_';
  if (c === '&' && /^&#?[A-Za-z0-9]+;/.test(text.slice(i, i + 40))) return '\\&';
  if (c === '|' && place === 'cell') return '\\|';
  // An email is left as written: GFM makes it a mail link, which the canvas shows as its text (`isTextAutolink`).
  return c;
}

/** The characters of a line, escaped where they could be read as anything but text. */
function escapeChars(line: string, place: TextPlace): string {
  let out = '';
  for (let i = 0; i < line.length; i++) out += escapeChar(line, i, place);
  return out;
}

/**
 * An address in text, as GFM would make a link of it: up to a space or a character an address can't hold here (a
 * control character can't be in an autolink).
 */
const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>|`\\\p{Cc}]*/giu;

/** An address's end, without what GFM leaves out of one: punctuation after it, a closing bracket it didn't open. */
function addressEnd(address: string): string {
  let end = address.replace(/[?!.,:*_~"']+$/, '');
  while (end.endsWith(')') && end.split('(').length < end.split(')').length)
    end = end.slice(0, -1).replace(/[?!.,:*_~"']+$/, '');
  return end;
}

/** A scheme or `www.` with nothing after it, which is text (GFM links `www`, which the canvas shows as text). */
const isNameless = (address: string) => !/^(https?:\/\/|www\.)./i.test(address) || isNamelessWww(address);

/**
 * Unless a space follows, a nameless `www.` would take in what's written next (the `\` of a line break, an
 * escape), even at a line's end.
 */
const takesIn = (line: string, at: number, address: string) => {
  // What's written next: a control character isn't, and a byte-order mark is written as an entity.
  const next = writable(line.slice(at + 4))[0] ?? '';
  return /^www/i.test(address) && (next === BOM || !/\s/.test(next));
};

/**
 * Whether GFM starts an address at a `www.` after what's written before it: only at a line's start or after a space,
 * a tab, `(`, `*`, `_`, `[`, `]` or `~` (`previousWww` in micromark's autolink literals). Anywhere else its dot needs no
 * escape, and one would be written where it isn't needed.
 */
const startsAddress = (written: string) => {
  const before = written.at(-1);
  return before === undefined || /[ \t(*_[\]~]/.test(before);
};

/** What's written so far, then an address as a link to itself. */
function withLink(written: string, address: string, place: TextPlace): string {
  const link = /^www\./i.test(address)
    ? `[${escapeChars(address, place)}](${destination(`http://${address}`)})`
    : `<${address}>`;
  // A `!` before a `[` would make it an image.
  return link.startsWith('[') && /(^|[^\\])(\\\\)*!$/.test(written)
    ? `${written.slice(0, -1)}\\!${link}`
    : written + link;
}

/**
 * A line of text with the addresses in it. GFM makes a link of an address however it's escaped, and reads it to its
 * end in the source, taking in escapes and delimiters after it; so an address is written as a link that ends where
 * it does: `<https://…>`, or `[www.…](http://www.…)`. It reads as the same text, a link of its own address.
 */
function escapeLine(line: string, place: TextPlace, addresses: boolean): string {
  if (!addresses) return escapeChars(line, place);
  let out = '';
  let at = 0;
  for (const found of addressesIn(line)) {
    const { index, address } = found;
    if (found.nameless) {
      const before = out + escapeChars(line.slice(at, index), place);
      if (!takesIn(line, index, address) || !startsAddress(before)) continue;
      // So its dot is escaped.
      out = `${before}${address.slice(0, 3)}\\.`;
      at = index + 4;
      continue;
    }
    out = withLink(out + escapeChars(line.slice(at, index), place), address, place);
    at = index + address.length;
  }
  return out + escapeChars(line.slice(at), place);
}

/** An address in a line: where it starts, as GFM ends it, and how much of the line the search took for it. */
export interface FoundAddress {
  index: number;
  address: string;
  /** A scheme or `www.` with nothing after it, which is text. */
  nameless: boolean;
  /** The text up to a space or a character an address can't hold, which may run past the address (`address.`). */
  reach: number;
}

/**
 * The addresses in a line, in order, as the writer reads them. The search goes on just past a nameless one's `www.` or
 * scheme, since an address can start inside what it matched.
 */
function* addressesIn(line: string): Generator<FoundAddress> {
  const search = new RegExp(ADDRESS);
  for (let match = search.exec(line); match; match = search.exec(line)) {
    const address = addressEnd(match[0]);
    const nameless = isNameless(address);
    if (nameless) search.lastIndex = match.index + (/^www/i.test(address) ? 4 : address.indexOf('//') + 2);
    yield { index: match.index, address, nameless, reach: match[0].length };
  }
}

/**
 * The addresses in a line that the writer makes links of (`<https://…>`, `[www.…](http://www.…)`): every one with a name
 * after its scheme or `www.`. The editor links these as they're typed (`autoLink.ts`), so it shows what's written.
 */
export const linkedAddresses = (line: string): FoundAddress[] => [...addressesIn(line)].filter((f) => !f.nameless);

/**
 * A line's start, already escaped mid-line, escaped where it could open a block or make the line before it one: `#`,
 * `>`, `-`, `+`, `=` (a setext heading's underline), `|` and `:-` (a table's delimiter row, which makes the line
 * before it a table's header), and a number followed by `.` or `)`. Indentation is dropped, since four spaces would
 * make code. The rest of the block starts (`*`, `_`, a backtick, `~`, `<`, `[`) are escaped wherever they are.
 */
export function escapeLineStart(line: string): string {
  const text = line.replace(/^[ \t]+/, '');
  if (/^([#>+=|-]|:-)/.test(text)) return `\\${text}`;
  const number = /^(\d{1,9})([.)])/.exec(text);
  if (number) return `${number[1]}\\${text.slice(number[1]?.length ?? 0)}`;
  return text;
}

/**
 * Text for Markdown. `lineStart`: whether the text starts a line. `addresses`: whether an address in it is written as
 * a link (not when it's inside one already). A line break in the text stays one, in a paragraph: in a heading or a
 * table cell, which are one line, it's a space. Spaces before a line break are dropped, since two would make it a hard
 * break.
 */
export function escapeText(text: string, lineStart: boolean, place: TextPlace, addresses = true): string {
  // What's never written is taken out first, so it can't stand between an address and what follows it.
  const written = writable(text);
  const flat = place === 'flow' ? written : written.replace(/\n/g, ' ');
  return (
    flat
      .split('\n')
      // A blank line would end the paragraph.
      .filter((line, i, lines) => i === 0 || i === lines.length - 1 || line.trim())
      .map((line, i, lines) => {
        const kept = i < lines.length - 1 ? line.replace(/[ \t]+$/, '') : line;
        const escaped = escapeLine(kept, place, addresses);
        return i > 0 || lineStart ? escapeLineStart(escaped) : escaped;
      })
      .join('\n')
  );
}

/** Inline code: a run of backticks longer than any inside it, padded when the code starts or ends with one. */
export function codeSpan(code: string, place: TextPlace): string {
  const text = writable(code).replace(/\n/g, ' ');
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') || (/^ .* $/s.test(text) && text.trim() !== '') ? ' ' : '';
  const body = place === 'cell' ? text.replace(/\|/g, '\\|') : text;
  return `${fence}${pad}${body}${pad}${fence}`;
}

/**
 * A link's or an image's address, in angle brackets when a parenthesis in it would end it early. A backslash, an `&`
 * (which could start an entity) and an angle bracket are escaped, so it reads back as the same address.
 */
export const destination = (href: string): string => {
  const escaped = href.replace(/[\\&<>]/g, (c) => `\\${c}`);
  return /[()\s]/.test(href) ? `<${escaped}>` : escaped;
};

/** An image's alt text: nothing in it may close the brackets. */
export const altText = (alt: string): string => alt.replace(/[\\[\]]/g, (c) => `\\${c}`).replace(/\n/g, ' ');
