import { useCallback, useEffect, useRef, useState } from 'react';
import { retryDelay } from './saveRetry.ts';

export interface SaveRetry {
  /** Changes each time a failed save is due to be sent again: an effect that sends the board depends on it. */
  due: number;
  /** Saves in a row that didn't land, and whether browser storage took the board at the last one. */
  streak: { failures: number; held: boolean };
  /**
   * A save didn't land: ask for it again after a wait, longer for each failure in a row. `held` is whether browser
   * storage took the board. Stable across renders.
   */
  failed: (held: boolean) => void;
  /** A save landed, or the server answered with something to choose: the next failure starts over. Stable across renders. */
  landed: () => void;
}

const NONE = { failures: 0, held: false };

/** A board save that fails is sent again by itself, not left for the next change to it (`saveRetry.ts`). */
export function useSaveRetry(): SaveRetry {
  const [due, setDue] = useState(0);
  const [streak, setStreak] = useState(NONE);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failed = useCallback((held: boolean) => {
    failures.current += 1;
    setStreak({ failures: failures.current, held });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDue((n) => n + 1), retryDelay(failures.current));
  }, []);
  const landed = useCallback(() => {
    failures.current = 0;
    setStreak((s) => (s.failures === 0 ? s : NONE));
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { due, streak, failed, landed };
}
