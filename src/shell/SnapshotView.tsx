import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { SCROLL_MARK, snapshotPage } from '../shared/snapshots.ts';
import { deviceOf, type FrameModel } from './board.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { restingScreens } from './restingScreens.ts';
import { boardClock } from './slowClock.ts';
import { takePointerWhenSettled } from './snapshotPointer.ts';
import { snapshotStore } from './snapshotStore.ts';
import { lastSeenLabel, showsSnapshot } from './snapshots.ts';
import { snapshotWindows } from './snapshotWindows.ts';
import './Snapshot.css';

interface SnapshotViewProps {
  frame: FrameModel;
  connected: boolean;
  origins: FrameOrigins;
}

/**
 * A screen's last-seen snapshot, over its live page while the app isn't answering (SPEC.md, "Last-seen snapshots").
 * Served on the drafts' origin with a policy that sandboxes it and allows one script, the inspector that only reads:
 * nothing of the page's own runs. The board selects and comments on it through that inspector (`snapshotWindows.ts`),
 * and takes the pointer until it has answered, and in Interact, which a snapshot has no use for, so wheel and drag
 * move the board as they do over any screen. The frame allows scripts, and `allow-same-origin` besides: the
 * response's own `sandbox` policy lacks the second, so the page still has an origin of its own that can't reach the
 * canvas or the app, and a browser that refuses requests from frames with no origin (the Claude app's pane does)
 * would otherwise show it blank.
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
  // A screen at rest stands as its snapshot until its live page is there again (restingScreens.ts).
  const resting = useSyncExternalStore(restingScreens.subscribe, () => restingScreens.showsSnapshot(id));
  const shown = !!snapshot && showsSnapshot({ snapshot, path, appUp, upAt, connected, now, resting });
  // Said to the board, whose sizes then leave out a dialog that was open in the page under it.
  useEffect(() => {
    snapshotStore.setShowing(id, shown);
  }, [id, shown]);
  if (!snapshot || !shown) return null;
  const mark = snapshot.scrollY > 0 ? `#${SCROLL_MARK}` : '';
  const src = `${origins.draft}${snapshotPage(snapshot.id)}?v=${snapshot.takenAt}${mark}`;
  return (
    <>
      <SnapshotFrame id={id} src={src} path={path} />
      {/* Below the screen, never over the page's top. A screen at rest says so on its name bar instead. */}
      {!resting && <LastSeenTag takenAt={snapshot.takenAt} appUp={appUp} />}
    </>
  );
}

interface SnapshotFrameProps {
  id: string;
  src: string;
  path: string;
}

/** The frame itself, there while the screen shows its snapshot: held by `snapshotWindows`, so the board can tell which window a message came from. */
function SnapshotFrame({ id, src, path }: SnapshotFrameProps) {
  const readable = useSyncExternalStore(snapshotWindows.subscribe, () => !!snapshotWindows.reading()[id]);
  // Takes the pointer a moment after it can be read: a frame only just drawn isn't hit yet (snapshotPointer.ts).
  const [reading, setReading] = useState(false);
  useEffect(() => takePointerWhenSettled(readable, setReading), [readable]);
  const register = useCallback((el: HTMLIFrameElement | null) => snapshotWindows.register(id, el), [id]);
  return (
    <div className={`device-snapshot${reading ? ' is-reading' : ''}`} data-snapshot={id}>
      <iframe
        // Another page is another frame: its inspector has to say hello again, and `ref` starts it over.
        key={src}
        ref={register}
        src={src}
        title={`Last seen: ${path}`}
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        tabIndex={-1}
        aria-hidden="true"
      />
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
