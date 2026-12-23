import { useCallback, useEffect, useState } from 'react';
import { NOTICE_MS } from './blocked.ts';

/** Something an action on the board couldn't do, said over the board until it fades or is let go. */
export interface Trouble {
  /** What went wrong, or null when nothing is being said. */
  text: string | null;
  /** Say it. A newer one replaces the one showing and starts the time again. `keep` leaves it until it's dismissed. */
  say: (text: string, keep?: boolean) => void;
  dismiss: () => void;
  /** Take this back, if it's what is being said: it no longer holds. */
  unsay: (text: string) => void;
}

/** One line over the board for an action that failed with nothing else to show it (a request the server refused). */
export function useTrouble(): Trouble {
  const [said, setSaid] = useState<{ text: string; n: number; keep: boolean } | null>(null);
  const say = useCallback(
    (text: string, keep = false) => setSaid((last) => ({ text, keep, n: (last?.n ?? 0) + 1 })),
    [],
  );
  const dismiss = useCallback(() => setSaid(null), []);
  const unsay = useCallback((text: string) => setSaid((last) => (last?.text === text ? null : last)), []);
  useEffect(() => {
    if (!said || said.keep) return;
    const t = setTimeout(() => setSaid(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [said]);
  return { text: said?.text ?? null, say, dismiss, unsay };
}
