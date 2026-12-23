import { useSyncExternalStore } from 'react';
import { type EditHold, type EditHolds, holdOn } from '../shared/editHolds.ts';
import { boardClock } from './slowClock.ts';

/** Who has a waiting thread, while the take stands (threadTakes.ts). */
export function useThreadHold(holds: EditHolds, id: string): EditHold | undefined {
  const now = useSyncExternalStore(boardClock.subscribe, boardClock.now);
  return holdOn(holds, id, now);
}
