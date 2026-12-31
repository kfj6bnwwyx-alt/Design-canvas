// How wide a heading's text is, in ems of its own type: measured once per text by whatever can measure
// (`measureHeadings.ts`, in a browser). Where nothing can (tests, the server) it is an estimate.

/** Bold type is about this many of its sizes across a letter on average: the estimate where nothing can measure. */
export const LETTER = 0.58;
const SUB_LETTER = 0.5;

/** The heading's line (weight 800, letter spacing -0.02em) or its second line (weight 500). */
export type HeadingLine = 'text' | 'sub';

type Measure = (text: string, line: HeadingLine) => number | null;

const cache = new Map<string, number>();
let measured: Measure = () => null;

/** What measures from now on: called once, before anything is drawn, since a width is worked out once per text. */
export function measureWith(measure: Measure): void {
  measured = measure;
}

/** The width of `text` in ems of the type it is set in. */
export function lineEm(text: string, line: HeadingLine = 'text'): number {
  if (!text) return 0;
  const key = `${line}\u0000${text}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const em = measured(text, line) ?? text.length * (line === 'text' ? LETTER : SUB_LETTER);
  cache.set(key, em);
  return em;
}
