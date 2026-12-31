// Measures a heading's text with a canvas, in the board's font at the heading's weight and letter spacing, for
// `headingMeasure.ts`, which is told of it as the canvas and the published viewer start.

import type { HeadingLine } from '../model/headingMeasure.ts';

const SIZE = 100;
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

/** The width of `text` in ems of the type it is set in, or null where there is no canvas to measure it on. */
export function measuredHeading(text: string, line: HeadingLine): number | null {
  const ctx = canvasContext();
  if (!ctx || typeof getComputedStyle !== 'function' || !document.body) return null;
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  ctx.font = `${line === 'text' ? 800 : 500} ${SIZE}px ${family}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = line === 'text' ? `${-0.02 * SIZE}px` : '0px';
  const width = ctx.measureText(text).width;
  return Number.isFinite(width) && width > 0 ? width / SIZE : null;
}
