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
  /** The page's whole height, when it's more than a screen follows. */
  full?: number;
}
export type Fits = Record<string, Fit>;

/** What decides a screen's height: someone typed or dragged one, its page, or its window for a page that can't be fitted. */
export type HeightSource = 'set' | 'page' | 'window';

/** A page's content height, and how tall its window was when measured. */
export interface Reading {
  height: number;
  viewport: number;
  /** A dialog is open over the page, laid out against the window (inspector/pageLayer.ts). */
  layer?: boolean;
  /** The page had drawn a frame since its window changed, so its height says what it did about the window. */
  rendered?: boolean;
}

// A screen follows its page this far, and the page scrolls inside it after that: a long page would otherwise leave a
// board too tall to look at. Typing a height goes past it.
export const MAX_FOLLOWED_HEIGHT = 4000;
// A change this small is rounding, and doesn't move the screen.
const TOLERANCE = 1;
// Content that moves with the window by more or less than this per pixel is taken to be something loading late instead.
// The lower limit matters for a long jump: a small late change landing in the same reading as it is a tiny share of it.
const MIN_WINDOW_RATIO = 0.2;
const MAX_WINDOW_RATIO = 3;

/**
 * Whether content changed in step with the window between two readings. A page that sizes itself to its window does, and
 * following it grows the screen for ever; a page that grew by itself at that moment does too, by chance. So this only
 * makes it worth asking (screenWatch.ts).
 */
export function tiedToWindow(last: Reading | undefined, next: Reading): boolean {
  if (!last || last.viewport === next.viewport) return false;
  const change = next.height - last.height;
  if (Math.abs(change) <= TOLERANCE) return false;
  const ratio = change / (next.viewport - last.viewport);
  return ratio >= MIN_WINDOW_RATIO && ratio <= MAX_WINDOW_RATIO;
}

/** How a page's height is followed: its own, in limits, ignoring rounding. */
export function followFit(path: string, fit: Fit | undefined, next: Reading): Fit | undefined {
  const whole = clampFrameHeight(next.height);
  const height = Math.min(whole, MAX_FOLLOWED_HEIGHT);
  const full = whole > height ? whole : undefined;
  const same = (a: number | undefined, b: number | undefined) => a === b || Math.abs((a ?? 0) - (b ?? 0)) <= TOLERANCE;
  if (typeof fit?.height === 'number' && same(fit.height, height) && !!fit.full === !!full && same(fit.full, full))
    return undefined;
  return { path, height, ...(full && { full }) };
}

/**
 * Sizes with fitted heights over them: a resize still animates the width, and the page decides the height. While a
 * `layers` entry is true, a dialog is open over the page, whose window units are the device's, so the screen shows the
 * device's height (more if the page is longer) and goes back to its page's when the dialog closes.
 */
export function withFits(
  frames: FrameModel[],
  sizes: Record<string, Size>,
  fits: Fits,
  layers: Record<string, boolean> = {},
): Record<string, Size> {
  const out = { ...sizes };
  for (const frame of frames) {
    const height = fits[frame.id]?.height;
    if (frame.height !== undefined || typeof height !== 'number') continue;
    const device = deviceByName(frame.device);
    out[frame.id] = {
      width: sizes[frame.id]?.width ?? device.width,
      height: layers[frame.id] ? Math.max(height, device.height) : height,
    };
  }
  return out;
}

/**
 * The screens showing a dialog's height: open over their page, they're taller than the page is. They're drawn over the
 * screens around them, so the dialog can be reached all the way down.
 */
export function layeredScreens(
  frames: FrameModel[],
  fits: Fits,
  layers: Record<string, boolean>,
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const frame of frames) {
    const height = fits[frame.id]?.height;
    if (!layers[frame.id] || frame.height !== undefined || typeof height !== 'number') continue;
    if (deviceByName(frame.device).height > height) out[frame.id] = true;
  }
  return out;
}

// v2: heights measured with window units pinned; pages marked unfittable before that deserve another try.
const storageKey = (target: string) => `canvas:fits:v2:${target}`;

/** Fits stored for this target; anything malformed is dropped, since the next reading replaces it. */
export function loadFits(target: string): Fits {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(target)) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    const fits: Fits = {};
    for (const [id, fit] of Object.entries(stored)) {
      const { path, height, full } = (fit ?? {}) as { path?: unknown; height?: unknown; full?: unknown };
      if (typeof path !== 'string') continue;
      if (height === null) fits[id] = { path, height };
      else if (typeof height === 'number' && Number.isFinite(height))
        fits[id] = { path, height: clampFrameHeight(height), ...(typeof full === 'number' && { full }) };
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
