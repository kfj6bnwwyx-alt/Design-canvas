import { useEffect, useRef } from 'react';

/**
 * Calls `left` for each screen whose page has gone (`connected` is false for it: the app is down, or the page went
 * somewhere with no inspector), once each time. What was open in that page isn't, as far as the screen shows: a last-seen
 * snapshot is drawn over it, and a dialog's taller screen would leave the snapshot short of it.
 */
export function useLeftPages(connected: Record<string, boolean>, left: (frameId: string) => void): void {
  const gone = useRef(new Set<string>());
  const tell = useRef(left);
  tell.current = left;
  useEffect(() => {
    // One that has left the board is new if it comes back.
    for (const id of gone.current) if (!(id in connected)) gone.current.delete(id);
    for (const [id, up] of Object.entries(connected)) {
      if (up) gone.current.delete(id);
      else if (!gone.current.has(id)) {
        gone.current.add(id);
        tell.current(id);
      }
    }
  }, [connected]);
}
