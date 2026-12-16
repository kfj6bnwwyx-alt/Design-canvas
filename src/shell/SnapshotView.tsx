import { type PointerEvent, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { SCROLL_MARK, snapshotPage } from '../shared/snapshots.ts';
import { deviceOf, type FrameModel } from './board.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { restingScreens } from './restingScreens.ts';
import { boardClock } from './slowClock.ts';
import { type Down, pagePoint, shouldFollow, shouldReplay } from './snapshotPress.ts';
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
  const register = useCallback((el: HTMLIFrameElement | null) => snapshotWindows.register(id, el), [id]);
  const press = useReplayedPress(id);
  return (
    <div className={`device-snapshot${readable ? ' is-reading' : ''}`} data-snapshot={id} {...press}>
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

/**
 * A press Chrome drops on a frame only just drawn reaches the board with the frame's element as its target and the
 * snapshot's page never hears it: it is told to the inspector as the click it was (`snapshotPress.ts`). A press the page
 * hears stays in the frame, so none comes here twice.
 */
function useReplayedPress(id: string) {
  const down = useRef<Down | null>(null);
  const forget = useCallback(() => {
    down.current = null;
  }, []);
  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    down.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  }, []);
  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const start = down.current;
      // Used or not, this press is over: a later up never pairs with it.
      down.current = null;
      const frame = snapshotWindows.iframe(id);
      if (!start || !frame) return;
      const up = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      const takesPointer = getComputedStyle(frame).pointerEvents !== 'none';
      const at = pagePoint(up, frame.getBoundingClientRect(), { width: frame.clientWidth, height: frame.clientHeight });
      if (!at) return;
      if (shouldReplay({ down: start, up, button: e.button, ctrlKey: e.ctrlKey, takesPointer })) {
        snapshotWindows.press(id, at.x, at.y);
        return;
      }
      // In Interact the frame takes no pointer, so the click is the board's: it asks for the link under it.
      const modified = e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
      const click = { down: start, up, button: e.button, modified, trusted: e.nativeEvent.isTrusted };
      if (!takesPointer && shouldFollow(click)) snapshotWindows.followLink(id, at.x, at.y);
    },
    [id],
  );
  return { onPointerDown, onPointerUp, onPointerCancel: forget, onPointerLeave: forget };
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
