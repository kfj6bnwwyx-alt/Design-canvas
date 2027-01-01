// The fitted heights, kept in the project's `.canvas/fits.json` through the server (fitsParse.ts has the shape): what
// each screen's page measured, so a new browser starts with them and a published board draws each screen as tall as it
// was here. Browser storage stays the quick copy (fitStore.ts).

import type { FrameModel } from '../model/board.ts';
import type { Fits } from '../model/fit.ts';
import { parseSavedFits } from '../model/fitsParse.ts';
import { samePage } from '../shared/paths.ts';
import { acting } from './pageKey.ts';

const FITS_API = '/__canvas/api/fits';

/** The project's fits, from the server: none saved is an empty map, and null is when it can't be reached or read. */
export async function fetchFits(): Promise<Fits | null> {
  try {
    const res = await acting(FITS_API);
    return res.ok ? parseSavedFits(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Save the fits (the text `savedFitsText` made) in the project. Whether they landed. */
export async function sendFits(text: string): Promise<boolean> {
  try {
    const res = await fetch(FITS_API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: text });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * What a screen is to follow when the browser and the project both know its page: this browser's, which was measured
 * here and so is the later, wins; the project's fills in the screens this browser hasn't measured.
 */
export const withSavedFits = (here: Fits, project: Fits): Fits => ({ ...project, ...here });

/** The fits of the screens that are on the board: a screen taken off it leaves nothing in the project's file. */
export function fitsOfScreens(fits: Fits, ids: string[]): Fits {
  const on = new Set(ids);
  return Object.fromEntries(Object.entries(fits).filter(([id]) => on.has(id)));
}

/**
 * The kept fits less those measured on another page than their screen shows now: the board was changed elsewhere since.
 * The board is fitted to the window as it opens, so a height that isn't the page's would set its zoom for good.
 */
export function withoutOtherPages(kept: Fits, frames: FrameModel[]): Fits {
  const pages = new Map(frames.map((f) => [f.id, f.path]));
  return Object.fromEntries(Object.entries(kept).filter(([id, fit]) => samePage(pages.get(id) ?? fit.path, fit.path)));
}
