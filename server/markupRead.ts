/** One `<…>` in a page, as far as finding the head needs it: a start tag's name, lowercased, and its first characters. */
export interface Markup {
  tag?: string;
  /** Its first characters, enough to tell a doctype. */
  start: string;
}

const LETTER = /[a-z]/i;
const isSpace = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\f' || c === '\r';
/** Enough of the start for what it is (`<!--`), a comment that ends at once (`<!--->`) and a doctype (`<!doctype`). */
const START = 9;
/** Enough of a name to tell `head` and `html` from the rest. */
const NAME = 5;

/**
 * Where a tag's reading is, as the browser reads one: in its name, between attributes, in a name, in the space after
 * a name (an `=` could still come), after an `=`, or in a value, unquoted or in which quotes.
 */
type Mode = 'name' | 'between' | 'attribute' | 'spaceAfter' | 'afterEquals' | 'unquoted' | '"' | "'";

/** The mode after `c`, or 'end' when `c` is the `>` that ends the tag. */
const NEXT: Record<Mode, (c: string) => Mode | 'end'> = {
  name: (c) => (c === '>' ? 'end' : c === '/' || isSpace(c) ? 'between' : 'name'),
  between: (c) => (c === '>' ? 'end' : c === '/' || isSpace(c) ? 'between' : 'attribute'),
  attribute: (c) => {
    if (c === '>') return 'end';
    if (c === '/') return 'between';
    if (c === '=') return 'afterEquals';
    return isSpace(c) ? 'spaceAfter' : 'attribute';
  },
  // No `=` after the space: the space was between attributes, and so is `c`.
  spaceAfter: (c) => (c === '=' ? 'afterEquals' : isSpace(c) ? 'spaceAfter' : NEXT.between(c)),
  afterEquals: (c) => {
    if (c === '>') return 'end';
    if (c === '"' || c === "'") return c;
    return isSpace(c) ? 'afterEquals' : 'unquoted';
  },
  unquoted: (c) => (c === '>' ? 'end' : isSpace(c) ? 'between' : 'unquoted'),
  '"': (c) => (c === '"' ? 'between' : '"'),
  "'": (c) => (c === "'" ? 'between' : "'"),
};

type Kind = 'unknown' | 'tag' | 'endTag' | 'comment' | 'other' | 'text';

/**
 * Reading one `<…>` of a page that comes in a piece at a time. It's given each piece once, from its `<` on, and keeps
 * only where it is in it, so it reads each character once and holds none of the page, however long the tag and however
 * it's split.
 */
export class MarkupReader {
  private kind: Kind = 'unknown';
  private start = '';
  /** How much has been given, from the `<`. */
  private given = 0;
  private mode: Mode = 'name';
  private name = '';
  /** The end of what a comment has been searched in, for a `--!>` cut off there. */
  private tail = '';

  /** Read `text`, which follows what came before: how far past the `<` the markup ends, or -1 when not yet. */
  push(text: string): number {
    const at = this.given;
    const before = this.start;
    this.given += text.length;
    if (before.length < START) this.start = (before + text).slice(0, START);
    if (this.kind !== 'unknown') return this.read(text, at);
    this.kind = kindOf(this.start);
    // Until it's known, all that's come is in the start: read it from there.
    return this.kind === 'unknown' ? -1 : this.read(before + text, 0);
  }

  /** The markup, once it has ended or the page has. */
  markup(): Markup {
    return { tag: this.kind === 'tag' ? this.name.toLowerCase() : undefined, start: this.start };
  }

  /** Read `text`, which starts `at` past the `<`. */
  private read(text: string, at: number): number {
    switch (this.kind) {
      case 'text':
        return 1;
      case 'tag':
        return this.tagIn(text, at, 1);
      case 'endTag':
        return this.tagIn(text, at, 2);
      case 'comment':
        return this.commentIn(text, at);
      default:
        return this.after('>', text, at);
    }
  }

  /** A tag whose name starts `from` past the `<`. */
  private tagIn(text: string, at: number, from: number): number {
    for (let i = Math.max(0, from - at); i < text.length; i++) {
      if (this.mode === '"' || this.mode === "'") {
        i = text.indexOf(this.mode, i);
        if (i === -1) return -1;
      }
      const c = text[i];
      const next = NEXT[this.mode](c);
      if (next === 'end') return at + i + 1;
      if (this.mode === 'name' && next === 'name' && this.name.length < NAME) this.name += c;
      this.mode = next;
    }
    return -1;
  }

  /** `<!-->` and `<!--->` end at once; otherwise at `-->`, or `--!>`. */
  private commentIn(text: string, at: number): number {
    const s = this.start;
    if (s.length < 5) return -1;
    if (s[4] === '>') return 5;
    if (s.startsWith('->', 4)) return 6;
    const skip = Math.max(0, 4 - at);
    const searched = this.tail + text.slice(skip);
    const from = at + skip - this.tail.length;
    const m = /--!?>/.exec(searched);
    if (m) return from + m.index + m[0].length;
    // A `--!>` cut off here starts at most 3 back.
    this.tail = searched.slice(-3);
    return -1;
  }

  private after(close: string, text: string, at: number): number {
    const i = text.indexOf(close);
    return i === -1 ? -1 : at + i + close.length;
  }
}

/** What a `<…>` starting with `start` is, or 'unknown' while too little has come in to say. */
function kindOf(start: string): Kind {
  const next = start[1];
  if (next === undefined) return 'unknown';
  if (LETTER.test(next)) return 'tag';
  if (next === '?') return 'other';
  if (next !== '!' && next !== '/') return 'text';
  const third = start[2];
  if (third === undefined) return 'unknown';
  if (next === '/') return LETTER.test(third) ? 'endTag' : 'other';
  if (third !== '-') return 'other';
  if (start.length < 4) return 'unknown';
  return start[3] === '-' ? 'comment' : 'other';
}
