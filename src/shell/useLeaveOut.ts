import { useEffect, useRef } from 'react';
import type { MadeBy } from '../shared/components.ts';
import type { MatchRow } from './makeForm.ts';
import type { SimilarApi } from './useSimilar.ts';

/**
 * Leaves a match out of the form once it turns out to be a component already: putting another in its place would change
 * that component itself. Once each, so that one the person puts back stays.
 */
export function useLeaveOut(
  on: boolean,
  rows: readonly MatchRow[],
  made: ReadonlyMap<string, MadeBy | null>,
  takeOut: SimilarApi['takeOut'],
): void {
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (!on) done.current.clear();
  }, [on]);
  useEffect(() => {
    if (!on) return;
    for (const { key, page, selector, isIn, isOwn } of rows) {
      if (!made.get(key) || done.current.has(key)) continue;
      done.current.add(key);
      if (isIn && !isOwn) takeOut({ page, selector });
    }
  });
}
