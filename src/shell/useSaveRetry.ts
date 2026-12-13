import { useCallback, useEffect, useRef, useState } from 'react';
import { retryDelay } from './saveRetry.ts';

export interface SaveRetry {
  /** Changes each time a failed save is due to be sent again: an effect that sends the board depends on it. */
  due: number;
  /** A save didn't land: ask for it again after a wait, longer for each failure in a row. Stable across renders. */
  failed: () => void;
  /** A save landed: the next failure starts the waits again. Stable across renders. */
  landed: () => void;
}

/** A board save that fails is sent again by itself, not left for the next change to it (`saveRetry.ts`). */
export function useSaveRetry(): SaveRetry {
  const [due, setDue] = useState(0);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failed = useCallback(() => {
    failures.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDue((n) => n + 1), retryDelay(failures.current));
  }, []);
  const landed = useCallback(() => {
    failures.current = 0;
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { due, failed, landed };
}
