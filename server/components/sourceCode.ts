// A source file made ready to be read with patterns, and never run: what is in its comments and strings is blanked, and
// every run of blank space is cut to one or two characters. A pattern then goes by the code alone, and one with several
// `\s*` in a row can't be made to try every way to split a long run (a clone's file is untrusted). Where a place in it
// is in the file itself is kept beside it.

import { positionsIn } from '../../src/shared/sourcePlace.ts';

/** The largest file read for components, in bytes: one that is larger is no source someone writes by hand. */
export const MAX_CODE = 512 * 1024;

/** How much may be gone over again, for each character of the file, looking for the end of what never ends. */
const AGAIN = 20;

/** A declaration at the margin. One inside a string or a comment may say that it is no string (`Tom's a \`tick`). */
const AT_MARGIN = /(?:^|\n)(?:export|import|function|async|const|let|var|class)\b/;

const blank = (text: string): string => text.replace(/[^\n\r]/g, ' ');

/** A stretch to blank, and where to go on from. */
type Stretch = [from: number, to: number, next: number];

/** Finds the comments and strings of a text, in one go over it. */
class Hidden {
  private left: number;

  constructor(private readonly src: string) {
    this.left = src.length * AGAIN + 1000;
  }

  /** The stretch to blank that starts at `at`, or null when nothing starts there. */
  at(at: number): Stretch | null {
    const c = this.src[at];
    if (c === '/') return this.comment(at);
    const end = c === '"' || c === "'" ? this.quoteEnd(at) : c === '`' ? this.templateEnd(at) : -1;
    return end < 0 ? null : [at + 1, end - 1, end];
  }

  /** What was gone over for nothing. A text with no end to such stretches is given up. */
  private wasted(chars: number): -1 {
    this.left -= chars;
    if (this.left < 0) throw new Error('too tangled to read');
    return -1;
  }

  private comment(at: number): Stretch | null {
    const { src } = this;
    const second = src[at + 1];
    // `https://` in markup is no comment.
    if ((second !== '/' && second !== '*') || src[at - 1] === ':') return null;
    const end = second === '/' ? src.indexOf('\n', at) : src.indexOf('*/', at + 2);
    const to = end < 0 ? src.length : second === '/' ? end : end + 2;
    return [at, to, to];
  }

  /**
   * Just past the partner of the quote at `at`, or -1: one with no partner on its line is taken for text (an apostrophe
   * in markup), since a string can't go over a line.
   */
  private quoteEnd(at: number): number {
    const { src } = this;
    let i = at + 1;
    for (; i < src.length && src[i] !== '\n'; i++) {
      if (src[i] === '\\') i++;
      else if (src[i] === src[at]) return i + 1;
    }
    return this.wasted(i - at);
  }

  /** Just past the end of the template at `at`, with whatever it works out, or -1. */
  private templateEnd(at: number): number {
    const { src } = this;
    // What is open: a template's text, or braces in one's value.
    const open: ('`' | '{')[] = ['`'];
    let i = at + 1;
    while (i < src.length && open.length)
      i = open[open.length - 1] === '`' ? this.inText(i, open) : this.inValue(i, open);
    return open.length ? this.wasted(src.length - at) : i;
  }

  private inText(i: number, open: ('`' | '{')[]): number {
    const { src } = this;
    if (src[i] === '\\') return i + 2;
    if (src[i] === '`') open.pop();
    else if (src[i] === '$' && src[i + 1] === '{') {
      open.push('{');
      return i + 2;
    }
    return i + 1;
  }

  private inValue(i: number, open: ('`' | '{')[]): number {
    const c = this.src[i];
    if (c === '`' || c === '{') open.push(c);
    else if (c === '}') open.pop();
    else return this.at(i)?.[2] ?? i + 1;
    return i + 1;
  }
}

export class SourceCode {
  /** The code, with nothing in its strings and comments and no long blanks. A line that began at the margin still does. */
  readonly code: string;
  /**
   * The lines, from and to, of each string or comment with a declaration at the margin in it, and on to the next one
   * that can be seen: a lone backtick in markup, or `/*` in a pattern, opens one that isn't there, and what comes after
   * a declaration it hides isn't the one's before. What such lines belong to can't be told.
   */
  readonly unsure: [number, number][] = [];
  /** Where the file is again a fixed way ahead of the code: from this place in the code, and in the file. */
  private readonly moved: [code: number, file: number][] = [[0, 0]];
  private readonly lineOf: (offset: number) => number;

  constructor(private readonly text: string) {
    const position = positionsIn(text);
    this.lineOf = (offset) => position(offset).line;
    this.code = this.squeezed(this.masked());
  }

  private masked(): string {
    const { text } = this;
    const hidden = new Hidden(text);
    const out: string[] = [];
    /** The hidden stretches with a declaration in them. */
    const hiding: [from: number, to: number][] = [];
    let kept = 0;
    for (let at = 0; at < text.length; ) {
      const found = hidden.at(at);
      if (!found) {
        at++;
        continue;
      }
      const [from, to, next] = found;
      const inside = text.slice(from, to);
      if (AT_MARGIN.test(inside)) hiding.push([from, to]);
      out.push(text.slice(kept, from), blank(inside));
      kept = to;
      at = next;
    }
    const masked = out.join('') + text.slice(kept);
    this.markUnsure(masked, hiding);
    return masked;
  }

  /** Each stretch is in order, so the search for what is declared after it never goes back. */
  private markUnsure(masked: string, stretches: [number, number][]): void {
    const declared = new RegExp(AT_MARGIN.source, 'g');
    let next = -1;
    for (const [from, to] of stretches) {
      if (next < to) {
        declared.lastIndex = to;
        const found = declared.exec(masked);
        next = found ? found.index + found[0].search(/\w/) : masked.length;
      }
      const end = next < masked.length ? this.lineOf(next) - 1 : this.lineOf(next);
      this.unsure.push([this.lineOf(from), Math.max(this.lineOf(to), end)]);
    }
  }

  private squeezed(mask: string): string {
    const out: string[] = [];
    let kept = 0;
    let length = 0;
    for (const { 0: run, index } of mask.matchAll(/\s{2,}/g)) {
      const next = index + run.length;
      const short = !run.includes('\n') ? ' ' : run.endsWith('\n') ? '\n' : '\n ';
      out.push(mask.slice(kept, index), short);
      length += index - kept + short.length;
      this.moved.push([length, next]);
      kept = next;
    }
    return out.join('') + mask.slice(kept);
  }

  /** Where a place in the code is in the file. */
  inFile(at: number): number {
    let [low, high] = [0, this.moved.length];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.moved[middle][0] <= at) low = middle;
      else high = middle;
    }
    return this.moved[low][1] + at - this.moved[low][0];
  }

  /** The line of the file, from 1, that a place in the code is on. */
  line(at: number): number {
    return this.lineOf(this.inFile(at));
  }

  /** The first place in the code on a line of the file or after it; the code's end when there is none. */
  startOfLine(line: number): number {
    let [low, high] = [0, this.code.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.line(middle) < line) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  /** The file's own text between two places in the code. */
  written(from: number, to: number): string {
    return this.text.slice(this.inFile(from), this.inFile(to));
  }

  /** What the string says whose quote opens at `at` in the code. */
  string(at: number): string {
    const from = this.inFile(at);
    let end = from + 1;
    while (end < this.text.length && this.text[end] !== this.text[from]) end += this.text[end] === '\\' ? 2 : 1;
    if (end >= this.text.length) return '';
    return this.text.slice(from + 1, end).replace(/\\(["'`\\])/g, '$1');
  }

  /** Whether the file has more of what a pattern (with the `g` flag) finds than the code: some may be in what is no comment. */
  hides(pattern: RegExp): boolean {
    return (this.text.match(pattern)?.length ?? 0) > (this.code.match(pattern)?.length ?? 0);
  }
}

/** For readers that are given a text, or one made ready already. */
export const codeOf = (text: string | SourceCode): SourceCode =>
  typeof text === 'string' ? new SourceCode(text) : text;
