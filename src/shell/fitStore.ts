// The fitted heights (fit.ts) in browser storage, where they stop a screen jumping on every reload.

import type { Fits } from '../model/fit.ts';
import { parseFitMap } from '../model/fitsParse.ts';

// v2: heights measured with window units pinned; pages marked unfittable before that deserve another try.
const storageKey = (target: string) => `canvas:fits:v2:${target}`;

/** Fits stored for this target; anything malformed is dropped, since the next reading replaces it. */
export function loadFits(target: string): Fits {
  try {
    return parseFitMap(JSON.parse(localStorage.getItem(storageKey(target)) ?? '{}'));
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
