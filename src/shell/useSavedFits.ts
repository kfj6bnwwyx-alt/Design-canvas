import { type Dispatch, type SetStateAction, useEffect, useRef } from 'react';
import type { Fits } from '../model/fit.ts';
import { savedFitsText } from '../model/fitsParse.ts';
import { fetchFits, fitsOfScreens, sendFits, withSavedFits } from './savedFits.ts';

/** Measurements come in bursts as pages load: the project's file is written once they've settled. */
const SAVE_DELAY = 1500;

/**
 * Keeps the fitted heights in the project too (savedFits.ts): reads what a new browser has no measurement of, and writes
 * what changed once the screens have settled. Nothing is written before the project's copy has been read, so a
 * browser that couldn't reach it never replaces it, and a canvas whose heights match the project's writes nothing.
 */
export function useSavedFits(
  target: string | null,
  frameIds: string[] | undefined,
  fits: Fits,
  setFits: Dispatch<SetStateAction<Fits>>,
): void {
  // What the project holds, as far as we know; undefined until it has been read.
  const held = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!target) return;
    let current = true;
    held.current = undefined;
    fetchFits().then((project) => {
      if (!current || !project) return;
      held.current = savedFitsText(project);
      setFits((here) => withSavedFits(here, project));
    });
    return () => {
      current = false;
    };
  }, [target, setFits]);

  // The ids joined, so a board redrawn with the same screens doesn't restart the wait.
  const ids = frameIds?.join(',');
  useEffect(() => {
    if (!target || ids === undefined || held.current === undefined) return;
    const text = savedFitsText(fitsOfScreens(fits, ids.split(',')));
    if (text === null || text === held.current) return;
    const timer = setTimeout(() => {
      sendFits(text).then((landed) => {
        if (landed) held.current = text;
      });
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [target, ids, fits]);
}
