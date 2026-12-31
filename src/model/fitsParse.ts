// Fitted heights as they are stored (browser storage and the project's `.canvas/fits.json`) and read back: a plain,
// bounded map from a screen's id to what its page measured, which anything may have edited, so it's checked here.

import { isObject } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import { isPath } from '../shared/paths.ts';
import { clampFrameHeight } from './board.ts';
import type { Fit, Fits } from './fit.ts';

export const FITS_VERSION = 1;
/** The most screens a stored map keeps a height for: a board holds 50, and a longer map is cut as it's read. */
export const MAX_FITS = 200;
/** The most a save of the fits may be, in bytes of JSON. */
export const MAX_FITS_BYTES = 100_000;

/** One stored fit, or undefined when it isn't one. A page that can't be fitted is kept, so it isn't measured over again. */
function parseFit(v: unknown): Fit | undefined {
  if (!isObject(v) || !isPath(v.path)) return undefined;
  if (v.height === null) return { path: v.path, height: null };
  if (typeof v.height !== 'number' || !Number.isFinite(v.height)) return undefined;
  const full = typeof v.full === 'number' && Number.isFinite(v.full) ? { full: clampFrameHeight(v.full) } : {};
  return { path: v.path, height: clampFrameHeight(v.height), ...full };
}

/** Fits from untrusted JSON, one by one: what can't be read is dropped. */
export function parseFitMap(stored: unknown): Fits {
  const fits: Fits = {};
  if (!isObject(stored)) return fits;
  for (const [id, value] of Object.entries(stored)) {
    if (Object.keys(fits).length >= MAX_FITS) break;
    const fit = parseFit(value);
    if (isId(id) && fit) fits[id] = fit;
  }
  return fits;
}

/** What the project's file holds, read back: nothing for another version or a shape that isn't one. */
export function parseSavedFits(data: unknown): Fits {
  return isObject(data) && data.version === FITS_VERSION ? parseFitMap(data.fits) : {};
}

/** The text to save in the project; null when there's nothing to keep or it would be too big. */
export function savedFitsText(fits: Fits): string | null {
  if (Object.keys(fits).length === 0) return null;
  const text = JSON.stringify({ version: FITS_VERSION, fits: parseFitMap(fits) });
  return text.length <= MAX_FITS_BYTES ? text : null;
}
