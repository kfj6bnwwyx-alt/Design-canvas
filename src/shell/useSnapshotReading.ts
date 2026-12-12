import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { LEFT_GRACE, leftOnSnapshot, pinnable } from './snapshotReading.ts';
import { snapshotWindows } from './snapshotWindows.ts';
import type { SelectionApi } from './useSelection.ts';

/**
 * The screens showing a last-seen snapshot that can be inspected, which screens' pins can be followed (the snapshot
 * stands in for the page while the app is down), and letting go of a selection made on a snapshot that has gone
 * with no live page to carry it to after a while.
 */
export function useSnapshotReading(
  connected: Record<string, boolean>,
  selection: Pick<SelectionApi, 'selection' | 'elementGone'>,
) {
  const reading = useSyncExternalStore(snapshotWindows.subscribe, snapshotWindows.reading);
  const pinnableScreens = useMemo(() => pinnable(connected, reading), [connected, reading]);
  const left = leftOnSnapshot(selection.selection, reading);
  const elementGone = useRef(selection.elementGone);
  elementGone.current = selection.elementGone;
  // The live page takes over from the snapshot before it has loaded: the pick waits for it, which carries it over when
  // it's ready (`pageReady`), and is let go if the page never comes.
  const waiting = left && !connected[left] ? left : null;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => elementGone.current(waiting), LEFT_GRACE);
    return () => clearTimeout(timer);
  }, [waiting]);
  return { reading, pinnable: pinnableScreens };
}
