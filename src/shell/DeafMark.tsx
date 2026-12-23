import { useSyncExternalStore } from 'react';
import { DEAF_TEXT, DEAF_TITLE, saysDeaf } from './deafMark.ts';
import { frameHearing } from './frameHearing.ts';
import { restingScreens } from './restingScreens.ts';
import { snapshotStore } from './snapshotStore.ts';
import './HeldMark.css';

interface DeafMarkProps {
  frameId: string;
  connected: boolean;
  onReload: (frameId: string) => void;
}

/** On a screen's name bar when its page loaded and no inspector answers: why it takes no pointer, and a way out. */
export function DeafMark({ frameId, connected, onReload }: DeafMarkProps) {
  const deaf = useSyncExternalStore(frameHearing.subscribe, () => frameHearing.isDeaf(frameId));
  const resting = useSyncExternalStore(restingScreens.subscribe, () => restingScreens.isResting(frameId));
  const shown = useSyncExternalStore(snapshotStore.subscribe, () =>
    snapshotStore.shownKey.split('\n').includes(frameId),
  );
  const up = useSyncExternalStore(snapshotStore.subscribe, () => snapshotStore.isAppUp());
  if (!saysDeaf({ deaf, connected, resting, snapshotShown: shown, appUp: up })) return null;
  return (
    <span className="device-deaf" title={DEAF_TITLE}>
      <span className="device-deaf-text">{DEAF_TEXT}</span>
      <button
        type="button"
        className="device-deaf-reload"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onReload(frameId)}
      >
        Reload
      </button>
    </span>
  );
}
