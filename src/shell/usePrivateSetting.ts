import { useEffect, useSyncExternalStore } from 'react';
import { useServerEvent } from './serverEvents.ts';
import { snapshotStore } from './snapshotStore.ts';
import type { Trouble } from './useTrouble.ts';

/**
 * What the project leaves out of its last-seen snapshots (`.canvas/private.json`), followed as it's changed by hand:
 * the open screens are told, and a setting that can't be used is said over the board until it's put right or dismissed,
 * since nothing is kept meanwhile.
 */
export function usePrivateSetting({ say, unsay }: Pick<Trouble, 'say' | 'unsay'>): void {
  useServerEvent('private-setting', () => void snapshotStore.settingChanged());
  const problem = useSyncExternalStore(snapshotStore.subscribe, snapshotStore.problem);
  useEffect(() => {
    if (!problem) return;
    say(problem, true);
    return () => unsay(problem);
  }, [problem, say, unsay]);
}
