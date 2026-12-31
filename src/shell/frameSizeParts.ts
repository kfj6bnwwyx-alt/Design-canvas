// The plain pieces of what useFrameSizes keeps: which layers are seen, what a watch's answer does to the fits, and where
// a screen's height comes from. Kept apart so they can be tested without a board.

import type { FrameModel } from '../model/board.ts';
import { type Fits, followFit, type HeightSource } from '../model/fit.ts';
import type { Action } from './screenWatch.ts';

/** A copy of `all` without `id`. */
export function without<T>(all: Record<string, T>, id: string): Record<string, T> {
  const { [id]: _gone, ...rest } = all;
  return rest;
}

/**
 * The pages with a dialog open over them, less the screens showing a last-seen snapshot: those show their page's own
 * height, and whatever was open in the page under it isn't seen. `covered` is the snapshot store's key, one id a line.
 */
export function shownLayersOf(
  layers: Record<string, boolean>,
  covered: string | null | undefined,
): Record<string, boolean> {
  const over = new Set(covered ? covered.split('\n') : []);
  return Object.fromEntries(Object.entries(layers).filter(([id]) => !over.has(id)));
}

/** The fits after a watch's follow or window action on a screen at `path`; the same object if it changes nothing. */
export function fitsAfter(all: Fits, id: string, path: string, action: Action): Fits {
  if ('window' in action) return { ...all, [id]: { path, height: null } };
  if (!('follow' in action)) return all;
  const fit = followFit(path, all[id]?.path === path ? all[id] : undefined, action.follow);
  return fit ? { ...all, [id]: fit } : all;
}

/** Where a screen's height comes from. */
export function heightSourceOf(frame: FrameModel, fits: Fits): HeightSource {
  if (frame.height !== undefined) return 'set';
  return fits[frame.id]?.height === null ? 'window' : 'page';
}

/** How long the page is when it's more than the screen follows. */
export function fullHeightOf(frame: FrameModel, fits: Fits): number | undefined {
  return frame.height === undefined ? fits[frame.id]?.full : undefined;
}
