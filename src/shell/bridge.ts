import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CHANNEL, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { type FrameOrigins, isFrameOrigin } from './frameOrigins.ts';
import { parseInspectorMessage } from './inspectorParse.ts';
import { type LeaveOutStore, leaveOutStore } from './leaveOutStore.ts';
import { pageLoads } from './pageLoads.ts';
import { needsLivePage, type RestingScreens, restingScreens } from './restingScreens.ts';
import { SNAPSHOT_FROM, sentToSnapshot, takenFromLive, takenFromSnapshot } from './snapshotMessages.ts';
import { type SnapshotWindows, snapshotWindows } from './snapshotWindows.ts';
import { styleChanges } from './styleChanges.ts';
import { useLatest } from './useLatest.ts';

export interface Inspectors {
  /** Ref callback for each frame's iframe. */
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  send: (frameId: string, msg: ShellMessage) => void;
  iframe: (frameId: string) => HTMLIFrameElement | undefined;
  /** Switch a frame's inspector on, e.g. when its page loads (it also asks with `hello`). */
  welcome: (frameId: string) => void;
  /** The screen was sent to another page: what the page it's leaving says is stale, until the new one says hello. */
  leaving: (frameId: string) => void;
  /** The screen left the board: its next page is a new one, not the one it was sent away from. */
  forget: (frameId: string) => void;
}

/** How long a screen sent elsewhere ignores its old page, in ms: a page that never arrives (a download) mustn't mute it. */
const LEAVING = 15_000;
const isStale = (since: number | undefined) => since !== undefined && Date.now() - since < LEAVING;

/** What goes to a page before it's known to have an inspector: the welcome, and what must be known before it. */
const EARLY = new Set<ShellMessage['type']>(['welcome', 'leave-out']);

/** Which frame a message came from. */
function frameOf(frames: Map<string, HTMLIFrameElement>, source: MessageEventSource | null): string | undefined {
  for (const [id, el] of frames) if (el.contentWindow === source) return id;
  return undefined;
}

/** What a snapshot says once a press on it has done what it does. */
const ENDS_PRESS = new Set<InspectorMessage['type']>(['selected', 'deselected', 'comment-at', 'context-menu']);

/**
 * The screen a message came from, and whether it was its snapshot: a page's window, on one of the board's two origins
 * for pages, or a snapshot's, on the sandbox's origin ("null"). Neither is taken for the other.
 */
function whoSent(
  e: MessageEvent,
  origins: FrameOrigins,
  frames: Map<string, HTMLIFrameElement>,
  snapshots: SnapshotWindows,
): { id: string; snapshot: boolean } | undefined {
  if (e.origin === 'null') {
    const id = snapshots.frameOf(e.source);
    return id ? { id, snapshot: true } : undefined;
  }
  const id = isFrameOrigin(origins, e.origin) ? frameOf(frames, e.source) : undefined;
  return id ? { id, snapshot: false } : undefined;
}

/**
 * postMessage links to the inspectors running inside every canvas frame. The
 * frames are the app's origin or the drafts', not the shell's: messages are only
 * taken from those, and go only to the one a frame is showing, as far as it's
 * said. An inspector says `hello` and starts once the shell answers `welcome`.
 */
export function useInspectors(
  origins: FrameOrigins | null,
  /** `from` is the origin the browser says sent it, which a page can't forge; `SNAPSHOT_FROM` for a snapshot's inspector. */
  onMessage: (frameId: string, msg: InspectorMessage, from: string) => void,
  /** The frames showing snapshots: for tests, the page's own. */
  snapshots: SnapshotWindows = snapshotWindows,
  /** The screens at rest, which have no live page to hear a message: for tests, the page's own. */
  resting: RestingScreens = restingScreens,
  /** What the project leaves out of what a page says of itself: for tests, the page's own. */
  leftOut: LeaveOutStore = leaveOutStore,
): Inspectors {
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const handler = useLatest(onMessage);
  // What each frame last said hello from: a screen can move between the app and a draft.
  const shown = useRef(new Map<string, string>());
  // Screens sent elsewhere, and when: the page they're leaving can go on talking (a timer that moves its address).
  const sentAway = useRef(new Map<string, number>());

  /**
   * To a screen's snapshot, once its inspector has been answered, and only what that inspector reads. Its page has an
   * origin of its own that can't be named, so it's sent to any: the window is the one the snapshot's frame holds, which
   * can't navigate (no link in it goes anywhere, and its only script is the inspector).
   */
  const sendToSnapshot = useCallback(
    (frameId: string, msg: ShellMessage) => {
      if (snapshots.isWelcomed(frameId) && sentToSnapshot(msg))
        snapshots.iframe(frameId)?.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, '*');
    },
    [snapshots],
  );

  const sendToPage = useCallback(
    (frameId: string, msg: ShellMessage) => {
      const el = frames.current.get(frameId);
      // Until its inspector has said hello there's no page of ours to hear it, and a window that hasn't reached its page
      // yet is still the blank one, in the canvas's own origin: the browser would say so in the console. Only the welcome
      // for a load, and what goes with it, is sent ahead of that, to where the screen was sent.
      const target = el && (shown.current.get(frameId) ?? (EARLY.has(msg.type) ? new URL(el.src).origin : undefined));
      if (!el || !target) {
        // A screen at rest has no page to take what reads or changes the page: it's woken, and told once it's live.
        if (needsLivePage(msg) && resting.showsSnapshot(frameId)) {
          resting.queue(frameId, msg);
          resting.wake(frameId);
        }
        return;
      }
      el.contentWindow?.postMessage({ ...msg, channel: CHANNEL }, target);
    },
    [resting],
  );

  const send = useCallback(
    (frameId: string, msg: ShellMessage) => {
      sendToPage(frameId, msg);
      sendToSnapshot(frameId, msg);
    },
    [sendToPage, sendToSnapshot],
  );

  /** Answer a page: first what the project leaves out, so its inspector never describes anything without knowing. */
  const answer = useCallback(
    (say: (msg: ShellMessage) => void) => {
      const selectors = leftOut.selectors();
      if (selectors.length) say({ type: 'leave-out', selectors });
      say({ type: 'welcome' });
    },
    [leftOut],
  );

  // Changed by hand: every page and snapshot there is, and any that comes is told as it's answered.
  useEffect(
    () =>
      leftOut.subscribe(() => {
        const msg: ShellMessage = { type: 'leave-out', selectors: leftOut.selectors() };
        for (const id of shown.current.keys()) sendToPage(id, msg);
        for (const id of snapshots.screens()) sendToSnapshot(id, msg);
      }),
    [leftOut, snapshots, sendToPage, sendToSnapshot],
  );

  /** What a screen's snapshot says: heard from its own window only, whose origin is the sandbox's, "null". */
  const fromSnapshot = useCallback(
    (id: string, msg: InspectorMessage, source: MessageEventSource | null) => {
      if (msg.type === 'hello') {
        const to = snapshots.welcomed(id, source)?.contentWindow;
        answer((m) => to?.postMessage({ ...m, channel: CHANNEL }, '*'));
      } else if (msg.type === 'ready') {
        snapshots.ready(id, source, () => handler.current(id, msg, SNAPSHOT_FROM));
      } else if (!snapshots.isLoading(id, source) && snapshots.isWelcomed(id) && takenFromSnapshot(msg)) {
        if (msg.type === 'pressed') snapshots.pressStarted(id);
        handler.current(id, msg, SNAPSHOT_FROM);
        if (ENDS_PRESS.has(msg.type)) snapshots.pressDone(id);
      }
    },
    [snapshots, handler, answer],
  );

  /** What a screen's page says, from the origin the browser says it came from. */
  const fromPage = useCallback(
    (id: string, msg: InspectorMessage, origin: string) => {
      if (msg.type === 'hello') {
        sentAway.current.delete(id);
        pageLoads.note(id);
        styleChanges.reset(id);
        shown.current.set(id, origin);
        answer((m) => send(id, m));
      } else if (
        !isStale(sentAway.current.get(id)) &&
        takenFromLive(msg, snapshots.isReading(id) && !snapshots.isHandingOver(id))
      ) {
        handler.current(id, msg, origin);
        // What was said to the page while it wasn't there, now that it has loaded and been set up.
        if (msg.type === 'ready') for (const queued of resting.take(id)) send(id, queued);
      }
    },
    [handler, send, answer, snapshots, resting],
  );

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!origins || !isEnvelope<unknown>(e.data)) return;
      const msg = parseInspectorMessage(e.data);
      const sender = msg && whoSent(e, origins, frames.current, snapshots);
      if (!msg || !sender) return;
      if (sender.snapshot) fromSnapshot(sender.id, msg, e.source);
      else fromPage(sender.id, msg, e.origin);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [origins, snapshots, fromSnapshot, fromPage]);

  const register = useCallback((frameId: string, el: HTMLIFrameElement | null) => {
    if (el) frames.current.set(frameId, el);
    else {
      frames.current.delete(frameId);
      shown.current.delete(frameId);
    }
  }, []);

  /** The frame the person is looking at: the snapshot's while it can be inspected, which covers the page. */
  const iframe = useCallback(
    (frameId: string) => (snapshots.isReading(frameId) ? snapshots.iframe(frameId) : frames.current.get(frameId)),
    [snapshots],
  );
  const leaving = useCallback((frameId: string) => void sentAway.current.set(frameId, Date.now()), []);
  const forget = useCallback((frameId: string) => void sentAway.current.delete(frameId), []);
  const welcome = useCallback((frameId: string) => answer((m) => send(frameId, m)), [answer, send]);

  // One object for the shell's lifetime: effects that depend on it must not re-run every render.
  return useMemo(
    () => ({ register, send, iframe, welcome, leaving, forget }),
    [register, send, iframe, welcome, leaving, forget],
  );
}
