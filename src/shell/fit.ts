// A screen with no height of its own follows its page. The fitted heights are measurements, not decisions, so they
// stay out of the saved board (opening the canvas writes nothing to the project) and live in browser storage, where
// they stop a screen jumping on every reload.

import { clampFrameHeight, type FrameModel } from './board.ts';
import type { Size } from './camera.ts';
import { deviceByName } from './viewport.ts';

export interface Fit {
  path: string;
  /** How tall the page is; null when the page sizes itself to the window, and so can't be fitted. */
  height: number | null;
}
export type Fits = Record<string, Fit>;

/** What decides a screen's height: someone typed or dragged one, its page, or its window for a page that can't be fitted. */
export type HeightSource = 'set' | 'page' | 'window';

/** A page's content height, and how tall its window was when measured. */
export interface Reading {
  height: number;
  viewport: number;
}

// A change this small is rounding, and doesn't move the screen.
const TOLERANCE = 1;
// Content that moves with the window by more than this per pixel is taken to be something loading late instead.
const MAX_WINDOW_RATIO = 3;

/**
 * Whether content changed because the window did: a `100vh` hero with content below it is always taller than its
 * window, so following it would grow the screen forever.
 */
export function tiedToWindow(last: Reading | undefined, next: Reading): boolean {
  if (!last || last.viewport === next.viewport) return false;
  const change = next.height - last.height;
  if (Math.abs(change) <= TOLERANCE) return false;
  const ratio = change / (next.viewport - last.viewport);
  return ratio > 0 && ratio <= MAX_WINDOW_RATIO;
}

/** The fit after a reading, or undefined when nothing changes. */
export function nextFit(path: string, fit: Fit | undefined, last: Reading | undefined, next: Reading): Fit | undefined {
  // Known to follow the window; another page on this screen gets its own try.
  if (fit?.height === null && fit.path === path) return undefined;
  if (tiedToWindow(last, next)) return { path, height: null };
  const height = clampFrameHeight(next.height);
  if (typeof fit?.height === 'number' && Math.abs(fit.height - height) <= TOLERANCE) return undefined;
  return { path, height };
}

/** Sizes with fitted heights over them: a resize still animates the width, and the page decides the height. */
export function withFits(frames: FrameModel[], sizes: Record<string, Size>, fits: Fits): Record<string, Size> {
  const out = { ...sizes };
  for (const frame of frames) {
    const height = fits[frame.id]?.height;
    if (frame.height !== undefined || typeof height !== 'number') continue;
    out[frame.id] = { width: sizes[frame.id]?.width ?? deviceByName(frame.device).width, height };
  }
  return out;
}

const storageKey = (target: string) => `canvas:fits:${target}`;

/** Fits stored for this target; anything malformed is dropped, since the next reading replaces it. */
export function loadFits(target: string): Fits {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(target)) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    const fits: Fits = {};
    for (const [id, fit] of Object.entries(stored)) {
      const { path, height } = (fit ?? {}) as { path?: unknown; height?: unknown };
      if (typeof path !== 'string') continue;
      if (height === null) fits[id] = { path, height };
      else if (typeof height === 'number' && Number.isFinite(height))
        fits[id] = { path, height: clampFrameHeight(height) };
    }
    return fits;
  } catch {
    return {};
  }
}

export function saveFits(target: string, fits: Fits): void {
  try {
    localStorage.setItem(storageKey(target), JSON.stringify(fits));
  } catch {
    // Storage is full or blocked: screens measure again on load.
  }
}
