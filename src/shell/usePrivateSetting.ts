import { useEffect, useSyncExternalStore } from 'react';
import { leaveOutStore } from './leaveOutStore.ts';
import { useServerEvent } from './serverEvents.ts';
import { snapshotStore } from './snapshotStore.ts';
import type { Trouble } from './useTrouble.ts';

/** Say `text` over the board for as long as it holds, or until it's dismissed. */
function useSaid(text: string | null, { say, unsay }: Pick<Trouble, 'say' | 'unsay'>): void {
  useEffect(() => {
    if (!text) return;
    say(text, true);
    return () => unsay(text);
  }, [text, say, unsay]);
}

/**
 * What the project leaves out of every copy of a page (`.canvas/private.json`), followed as it's changed by hand: the
 * open screens are told, and a setting that can't be used is said over the board until it's put right or dismissed,
 * since nothing is kept meanwhile. So is a page the server won't keep a copy of for what is private in it.
 */
export function usePrivateSetting(trouble: Pick<Trouble, 'say' | 'unsay'>): void {
  useServerEvent('private-setting', () => {
    void leaveOutStore.read();
    void snapshotStore.settingChanged();
  });
  // Another canvas may answer after a restart, and what it said meanwhile went unheard.
  useServerEvent('board-now', () => void leaveOutStore.read());
  useSaid(useSyncExternalStore(leaveOutStore.subscribe, leaveOutStore.problem), trouble);
  useSaid(useSyncExternalStore(snapshotStore.subscribe, snapshotStore.refused), trouble);
}
