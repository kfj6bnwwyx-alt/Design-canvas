// The attributes of a JSX (or Vue, Svelte, Astro) tag, read from source text and never run. A value is left where it
// is, as a place in the text, so that each reader takes from it what it needs.

import { stringAt, unitEnd } from './jsLiteral.ts';

export type JsxPart =
  | { spread: false; name: string; value: number | null; end: number }
  /** `{...rest}`, which may give the tag anything. */
  | { spread: true; end: number };

export interface JsxTag {
  parts: JsxPart[];
  selfClosing: boolean;
  /** Its `>` was found. */
  closed: boolean;
  /** Just after the tag's `>`, or the text's end. */
  end: number;
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);

/** Where the value that starts at `at` ends. */
export function valueEnd(src: string, at: number): number {
  if (src[at] === '{') return unitEnd(src, at);
  return stringAt(src, at)?.end ?? Math.max(unitEnd(src, at), at + 1);
}

/** The attribute at `at`, or null when what's there isn't one. */
function readAttribute(src: string, at: number): JsxPart | null {
  const name = /^[\w:.-]+/.exec(src.slice(at, at + 80))?.[0];
  if (!name) return null;
  const after = at + name.length;
  if (src[after] !== '=') return { spread: false, name, value: null, end: after };
  return { spread: false, name, value: after + 1, end: valueEnd(src, after + 1) };
}

/** What a brace standing where an attribute would is: a spread, or a comment or the like, which says nothing. */
function braced(src: string, at: number): { part: JsxPart | null; end: number } {
  const end = unitEnd(src, at);
  return { part: /^\{\s*\.\.\./.test(src.slice(at, at + 40)) ? { spread: true, end } : null, end };
}

/** What is at `at` inside a tag, and where to go on from. */
function nextPart(src: string, at: number): { part: JsxPart | null; end: number } {
  if (src[at] === '{') return braced(src, at);
  const part = isSpace(src[at]) ? null : readAttribute(src, at);
  return { part, end: part ? part.end : at + 1 };
}

/** A tag whose name ends at `from`. */
export function readJsxTag(src: string, from: number): JsxTag {
  const parts: JsxPart[] = [];
  let at = from;
  while (at < src.length && src[at] !== '>' && !src.startsWith('/>', at)) {
    const { part, end } = nextPart(src, at);
    if (part) parts.push(part);
    at = end;
  }
  const selfClosing = src.startsWith('/>', at);
  const closed = selfClosing || src[at] === '>';
  return { parts, selfClosing, closed, end: Math.min(at + (selfClosing ? 2 : 1), src.length) };
}
