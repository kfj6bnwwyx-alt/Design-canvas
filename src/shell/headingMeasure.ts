// How wide a heading's text is, in ems of its own type: measured once per text with a canvas, in the board's font at
// the heading's weight and letter spacing. Where there is no canvas (tests, the server) it is an estimate.

/** Bold type is about this many of its sizes across a letter on average: the estimate where nothing can measure. */
export const LETTER = 0.58;
const SUB_LETTER = 0.5;

/** The heading's line (weight 800, letter spacing -0.02em) or its second line (weight 500). */
export type HeadingLine = 'text' | 'sub';

const SIZE = 100;
const cache = new Map<string, number>();
let context: CanvasRenderingContext2D | null | undefined;

function canvasContext(): CanvasRenderingContext2D | null {
  if (context !== undefined) return context;
  try {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  } catch {
    context = null;
  }
  return context;
}

function measured(text: string, line: HeadingLine): number | null {
  const ctx = canvasContext();
  if (!ctx || typeof getComputedStyle !== 'function' || !document.body) return null;
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  ctx.font = `${line === 'text' ? 800 : 500} ${SIZE}px ${family}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = line === 'text' ? `${-0.02 * SIZE}px` : '0px';
  const width = ctx.measureText(text).width;
  return Number.isFinite(width) && width > 0 ? width / SIZE : null;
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
