import { useSyncExternalStore } from 'react';
import { snapshotStore } from './snapshotStore.ts';
import { snapshotTrail } from './snapshotTrail.ts';
import './HeldMark.css';

interface BackMarkProps {
  frameId: string;
  /** The page the screen shows. */
  path: string;
  onBack: (frameId: string) => void;
}

/** On a screen's name bar after a link was followed on its last-seen snapshot: the way back, while the app is down. */
export function BackMark({ frameId, path, onBack }: BackMarkProps) {
  const to = useSyncExternalStore(snapshotTrail.subscribe, () => snapshotTrail.backTo(frameId, path));
  const up = useSyncExternalStore(snapshotStore.subscribe, () => snapshotStore.isAppUp());
  if (to === null || up) return null;
  return (
    <button
      type="button"
      className="device-back"
      title={`Back to ${to}`}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={() => onBack(frameId)}
    >
      <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true">
        <path d="M6.5 1.5 3 5l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      Back
    </button>
  );
}
