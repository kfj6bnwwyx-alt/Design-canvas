import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { SCROLL_MARK, snapshotPage } from '../shared/snapshots.ts';
import { deviceOf, type FrameModel } from './board.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { boardClock } from './slowClock.ts';
import { snapshotStore } from './snapshotStore.ts';
import { lastSeenLabel, showsSnapshot } from './snapshots.ts';
import './Snapshot.css';

interface SnapshotViewProps {
  frame: FrameModel;
  connected: boolean;
  origins: FrameOrigins;
}

/**
 * A screen's last-seen snapshot, over its live page while the app isn't answering (SPEC.md, "Last-seen snapshots").
 * It's for looking only: served on the drafts' origin with a policy that sandboxes it and allows no script, in a frame
 * that allows none either, so nothing in it runs, and the board takes the pointer, so wheel and drag move the board as
 * they do over any screen. The frame keeps `allow-same-origin` alone: the response's own `sandbox` policy still gives
 * the page an origin of its own, and a browser that refuses requests from frames with no origin (the Claude app's
 * pane does) would otherwise show it blank.
 */
export function SnapshotView({ frame, connected, origins }: SnapshotViewProps) {
  const { path } = frame;
  const width = deviceOf(frame).width;
  const read = useCallback(() => snapshotStore.frame(path, width), [path, width]);
  const { snapshot, appUp, upAt } = useSyncExternalStore(snapshotStore.subscribe, read);
  // Mounted with its screen, so gone with it: a snapshot it had on its way isn't sent.
  const id = frame.id;
  useEffect(() => () => snapshotStore.screenGone(id), [id]);
  const now = Date.now();
  const shown = !!snapshot && showsSnapshot({ snapshot, path, appUp, upAt, connected, now });
  // Said to the board, whose sizes then leave out a dialog that was open in the page under it.
  useEffect(() => {
    snapshotStore.setShowing(id, shown);
  }, [id, shown]);
  if (!snapshot || !shown) return null;
  const mark = snapshot.scrollY > 0 ? `#${SCROLL_MARK}` : '';
  const src = `${origins.draft}${snapshotPage(snapshot.id)}?v=${snapshot.takenAt}${mark}`;
  return (
    <div className="device-snapshot" data-snapshot={frame.id}>
      <iframe
        src={src}
        title={`Last seen: ${path}`}
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        tabIndex={-1}
        aria-hidden="true"
      />
      <LastSeenTag takenAt={snapshot.takenAt} appUp={appUp} />
    </div>
  );
}

/** How long ago the snapshot was taken, moving on by itself with the board's slow clock. */
function LastSeenTag({ takenAt, appUp }: { takenAt: number; appUp: boolean | null }) {
  const now = useSyncExternalStore(boardClock.subscribe, boardClock.now);
  return (
    <span className="device-snapshot-tag" role="status">
      {lastSeenLabel(takenAt, now, appUp)}
    </span>
  );
}
