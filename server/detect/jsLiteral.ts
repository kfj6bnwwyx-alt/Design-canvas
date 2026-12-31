// A reader for the object literals in a JS or TS config, without running any of
// it: strings, numbers, arrays and objects are read, and anything computed (a
// call, an identifier, a spread, a template with `${}`) is `SKIPPED`, its place
// kept so a key still counts. It never throws and stops at a depth and a size.

import { spend } from '../readBudget.ts';
import { declared } from './declared.ts';

/** What stands for a value that can't be read without running the code. */
export const SKIPPED = Symbol('skipped');

export type Lit = string | number | Lit[] | { [key: string]: Lit } | typeof SKIPPED;

/**
 * Objects and arrays read only in part: a spread, a computed key, a cut at the
 * size limit or text that ended inside them. Held apart so a table of names can
 * tell it has every name from one that may have more.
 */
const partial = new WeakSet<object>();
export const isPartial = (value: Lit | undefined): boolean =>
  typeof value === 'object' && value !== null && partial.has(value);

const MAX_DEPTH = 12;
const MAX_ENTRIES = 5000;

const isSpace = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '﻿';
const isTerminator = (c: string | undefined) => c === undefined || c === ',' || c === '}' || c === ']';
const OPENERS = '{[(';
const CLOSERS = '}])';

/** One parse: the text, where it's up to, and how many entries it has taken. */
class Reader {
  at = 0;
  entries = 0;
  constructor(readonly src: string) {}

  /** Past whitespace and comments. */
  skipSpace(): void {
    const { src } = this;
    for (;;) {
      spend();
      if (isSpace(src[this.at] ?? 'x')) this.at++;
      else if (src.startsWith('//', this.at)) this.at = lineEnd(src, this.at);
      else if (src.startsWith('/*', this.at)) {
        const end = src.indexOf('*/', this.at + 2);
        this.at = end < 0 ? src.length : end + 2;
      } else return;
    }
  }

  /** Past a quoted string or a template (its `${}` included) starting at `at`. */
  skipQuoted(): void {
    const { src } = this;
    const quote = src[this.at++];
    while (this.at < src.length && src[this.at] !== quote) {
      if (src[this.at] === '\\') this.at++;
      else if (quote === '`' && src.startsWith('${', this.at)) this.skipBalanced();
      this.at++;
      spend();
    }
    this.at++;
  }

  /** From an opener to just before its closer (the caller steps over it). */
  skipBalanced(): void {
    const { src } = this;
    let depth = 0;
    for (; this.at < src.length; this.at++) {
      spend();
      const c = src[this.at];
      if (c === '"' || c === "'" || c === '`') {
        this.skipQuoted();
        this.at--;
      } else if (c === '/' && (src[this.at + 1] === '/' || src[this.at + 1] === '*')) {
        this.skipSpace();
        this.at--;
      } else if (OPENERS.includes(c)) depth++;
      else if (CLOSERS.includes(c) && --depth === 0) return;
    }
  }

  /** Past an expression we won't read: up to a `,` or the closer of what holds it. */
  skipExpression(): void {
    const { src } = this;
    while (this.at < src.length && !isTerminator(src[this.at])) {
      spend();
      const c = src[this.at];
      if (c === '"' || c === "'" || c === '`') this.skipQuoted();
      else if (c === '/' && (src[this.at + 1] === '/' || src[this.at + 1] === '*')) this.skipSpace();
      else if (OPENERS.includes(c)) {
        this.skipBalanced();
        this.at++;
      } else this.at++;
    }
  }

  /** A string literal's text, or null for a template with `${}`. */
  string(): string | null {
    const { src } = this;
    const quote = src[this.at++];
    let out = '';
    while (this.at < src.length && src[this.at] !== quote) {
      const c = src[this.at];
      if (quote === '`' && src.startsWith('${', this.at)) return null;
      if (c === '\\') this.at++;
      out += src[this.at] ?? '';
      spend();
      this.at++;
    }
    this.at++;
    return out;
  }

  /** A value, or `SKIPPED` with the reader past it. */
  value(depth: number): Lit {
    this.skipSpace();
    const start = this.at;
    const found = this.literal(depth);
    this.skipSpace();
    // `'a' + b` or `x.y` isn't the literal it began with.
    if (found !== SKIPPED && !isTerminator(this.src[this.at])) {
      this.at = start;
      this.skipExpression();
      return SKIPPED;
    }
    return found;
  }

  /** A value with nothing checked after it. */
  literal(depth: number): Lit {
    const c = this.src[this.at];
    if (depth > MAX_DEPTH) return this.give();
    if (c === '{') return this.object(depth);
    if (c === '[') return this.array(depth);
    if (c === '"' || c === "'" || c === '`') return this.text();
    const m = /^-?\d*\.?\d+/.exec(this.src.slice(this.at, this.at + 32));
    if (m) {
      this.at += m[0].length;
      return Number(m[0]);
    }
    return this.give();
  }

  private text(): Lit {
    const start = this.at;
    const found = this.string();
    if (found !== null) return found;
    this.at = start;
    return this.give();
  }

  private give(): Lit {
    this.skipExpression();
    return SKIPPED;
  }

  private array(depth: number): Lit {
    const out: Lit[] = [];
    this.at++;
    for (;;) {
      this.skipSpace();
      const c = this.src[this.at];
      if (c === undefined) return this.cut(out);
      if (c === ']') {
        this.at++;
        return out;
      }
      const before = this.at;
      if (c === ',') this.at++;
      else if (++this.entries > MAX_ENTRIES) return this.cut(out);
      else out.push(this.value(depth + 1));
      if (this.at === before) this.at++;
    }
  }

  private object(depth: number): Lit {
    const out: Record<string, Lit> = {};
    this.at++;
    for (;;) {
      this.skipSpace();
      const c = this.src[this.at];
      if (c === undefined) return this.cut(out);
      if (c === '}') {
        this.at++;
        return out;
      }
      const before = this.at;
      if (c === ',') this.at++;
      else if (++this.entries > MAX_ENTRIES) return this.cut(out);
      else this.member(out, depth);
      if (this.at === before) this.at++;
    }
  }

  /** A table that stops short of what the text holds. */
  private cut<T extends object>(out: T): T {
    partial.add(out);
    return out;
  }

  /** `key: value`, a shorthand, a method, a spread or a computed key. */
  private member(out: Record<string, Lit>, depth: number): void {
    const key = this.key();
    this.skipSpace();
    if (key === null) {
      this.skipExpression();
      this.cut(out);
      return;
    }
    if (this.src[this.at] === ':') {
      this.at++;
      out[key] = this.value(depth + 1);
    } else {
      // `name,` is a shorthand for a variable and `name() {}` a method: neither is readable.
      this.skipExpression();
      out[key] = SKIPPED;
    }
  }

  /** A property name, or null when it isn't a plain one (`...spread`, `[computed]`). */
  private key(): string | null {
    const c = this.src[this.at];
    if (c === '"' || c === "'") return this.string();
    if (this.src.startsWith('...', this.at)) return null;
    const m = /^[\w$.-]+/.exec(this.src.slice(this.at, this.at + 200));
    if (!m) return null;
    this.at += m[0].length;
    return m[0];
  }
}

function lineEnd(src: string, from: number): number {
  const end = src.indexOf('\n', from);
  return end < 0 ? src.length : end;
}

/**
 * Where the unit that begins at `at` ends (the index just after it): a quoted string or template, a bracketed group or
 * a comment as a whole, or one character for anything else. For readers that walk source text by hand and need to step
 * over a group without reading it. Never throws; an unfinished group ends at the text's end.
 */
export function unitEnd(src: string, at: number): number {
  spend();
  const reader = new Reader(src);
  reader.at = at;
  const c = src[at];
  if (c === '"' || c === "'" || c === '`') reader.skipQuoted();
  else if (c !== undefined && OPENERS.includes(c)) {
    reader.skipBalanced();
    reader.at++;
  } else if (c === '/' && (src[at + 1] === '/' || src[at + 1] === '*')) reader.skipSpace();
  else reader.at++;
  return Math.min(Math.max(reader.at, at + 1), src.length);
}

/** The plain string literal that begins at `at` (text, and where it ends), or null: a template with `${}`, or not a string. */
export function stringAt(src: string, at: number): { text: string; end: number } | null {
  const c = src[at];
  if (c !== '"' && c !== "'" && c !== '`') return null;
  const reader = new Reader(src);
  reader.at = at;
  const text = reader.string();
  return text === null ? null : { text, end: Math.min(reader.at, src.length) };
}

/** The literal that begins at `at`, which must be at its `{`. */
export function readLiteralAt(src: string, at: number): Lit {
  const reader = new Reader(src);
  reader.at = at;
  return reader.literal(0);
}

/** A variable's value from its `=`, through the call that is given it. */
const VALUE = /=\s*(?:[\w$.]+\s*\(\s*)?/y;

/**
 * Where the object a config exports begins: after `module.exports =` or
 * `export default`, through `defineConfig(…)` or a variable it names. Null when
 * there's no object literal to be found.
 */
export function exportedObjectAt(src: string): number | null {
  const head = /(?:module\.exports\s*=|export\s+default)\s*/.exec(src);
  if (!head) return null;
  let at = head.index + head[0].length;
  const wrapper = /^[\w$.]+\s*\(\s*/.exec(src.slice(at, at + 200));
  if (wrapper) at += wrapper[0].length;
  if (src[at] === '{') return at;
  const name = /^[\w$]+/.exec(src.slice(at, at + 200))?.[0];
  if (!name) return null;
  for (const { name: other, equals } of declared(src, /[=;{]/g)) {
    if (other !== name) continue;
    VALUE.lastIndex = equals;
    const start = equals + (VALUE.exec(src)?.[0].length ?? 0);
    return src[start] === '{' ? start : null;
  }
  return null;
}
