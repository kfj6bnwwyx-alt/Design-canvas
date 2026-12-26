// Where an element is written in the project's source, as an optional adapter in the project's own dev build says it on
// the element (SPEC.md section 4, "Source mapping"). The one contract between any framework's adapter and the canvas.
// What a page says is untrusted: everything that takes a place goes by `isSourcePlace`. Pure.

import { isProjectPath } from './tokens.ts';

/** The attribute an adapter puts on host elements, in development only: `src/Card.tsx:12:5`. */
export const SOURCE_ATTRIBUTE = 'data-canvas-source';

/** A place in a file of the project: line and column from 1, the column in UTF-16 units, at the `<` of the tag. */
export interface SourcePlace {
  /** Relative to the project's folder (the nearest one with a `package.json`), with `/`. */
  file: string;
  line: number;
  column: number;
}

const PLACE = /^([^:]+):([1-9]\d{0,6}):([1-9]\d{0,6})$/;
/** Nothing that could be markup, a second line or a trick of direction where the path is shown or given to Claude. */
const ODD = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>"`]/u;

/** A relative path written plainly: no scheme or drive (no `:` at all), no `..`, `.` or empty part. */
const isPlainPath = (file: string): boolean =>
  isProjectPath(file) && !file.includes(':') && !ODD.test(file) && !file.split('/').some((p) => p === '.' || p === '');

/** The place a value names, or null for anything but a well-formed one. */
export function parseSourcePlace(value: unknown): SourcePlace | null {
  if (typeof value !== 'string' || value.length > 320) return null;
  const m = PLACE.exec(value);
  return m && isPlainPath(m[1]) ? { file: m[1], line: Number(m[2]), column: Number(m[3]) } : null;
}

export const isSourcePlace = (value: unknown): value is string => parseSourcePlace(value) !== null;

/** A place as the attribute holds it, or null when its path is one the canvas wouldn't take. */
export function writeSourcePlace({ file, line, column }: SourcePlace): string | null {
  const text = `${file}:${line}:${column}`;
  return isSourcePlace(text) ? text : null;
}

/** The line and column of offsets in a text, both from 1. A line ends at LF, CR LF or CR. */
export function positionsIn(text: string): (offset: number) => { line: number; column: number } {
  const starts = [0, ...Array.from(text.matchAll(/\r\n|\r|\n/g), (m) => m.index + m[0].length)];
  return (offset) => {
    let [low, high] = [0, starts.length];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= offset) low = middle;
      else high = middle;
    }
    return { line: low + 1, column: offset - starts[low] + 1 };
  };
}
