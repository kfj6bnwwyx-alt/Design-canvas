import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CommentAnchor } from '../shared/comment.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { deviceOf, type FrameModel, sizeOf } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { Size } from './camera.ts';
import { offsetIn, PinRectStore, pinRefsFor, placePins, statusOf } from './pins.ts';
import type { Tool } from './Stage.tsx';
import type { useCamera } from './useCamera.ts';
import type { useComments } from './useComments.ts';
import type { PanelView } from './useUiState.ts';

const NO_FRAMES: FrameModel[] = [];

interface Options {
  frames: FrameModel[] | undefined;
  sizes: Record<string, Size>;
  connected: Record<string, boolean>;
  activeFrame: FrameModel | undefined;
  comments: Pick<ReturnType<typeof useComments>, 'create' | 'move' | 'threads'>;
  camera: Pick<ReturnType<typeof useCamera>, 'animateTo' | 'fitting' | 'getView'>;
  inspectors: Inspectors;
  tool: Tool;
  setTool: (tool: Tool) => void;
  setPanelView: (view: PanelView) => void;
}

/** Writing, opening and moving comments: the thread open in the panel, a pin being written, and where pins are. */
export function useCommentFlow(opts: Options) {
  const { sizes, connected, comments, camera, inspectors, tool, setTool, setPanelView } = opts;
  const frames = opts.frames ?? NO_FRAMES;
  const [openThread, setOpenThread] = useState<string | null>(null);
  // The comment floating open beside its pin, and the screen whose pin it was.
  const [floating, setFloating] = useState<{ id: string; frameId: string | null } | null>(null);
  const [draft, setDraft] = useState<{
    anchor: CommentAnchor;
    breakpoint?: string;
    at: { x: number; y: number };
    frameId: string | null;
  } | null>(null);
  // A thread waiting for a click to pin it somewhere new.
  const [repinning, setRepinning] = useState<string | null>(null);
  // A comment change that failed out of view (re-pinning), shown in the Comments panel.
  const [commentError, setCommentError] = useState('');
  const pinRects = useMemo(() => new PinRectStore(), []);
  // Re-renders only when a pin is found, moved or lost: not as pages scroll.
  useSyncExternalStore(pinRects.subscribe, () => statusOf(pinRects.get()));
  const tracked = useRef<Record<string, string>>({});

  // Each screen follows the elements its page's threads are pinned to; sent only when the list changes.
  useEffect(() => {
    for (const f of frames) {
      if (!connected[f.id]) continue;
      const pins = pinRefsFor(comments.threads, f, floating?.id ?? openThread);
      const key = JSON.stringify(pins);
      if (tracked.current[f.id] === key) continue;
      tracked.current[f.id] = key;
      inspectors.send(f.id, { type: 'track-pins', pins });
    }
  }, [frames, connected, comments.threads, openThread, floating?.id, inspectors]);

  // Re-pinning belongs to its open thread: leaving it (or the thread going) disarms it, so a
  // later click never moves a thread that's out of sight. A thread deleted elsewhere closes.
  useEffect(() => {
    const exists = (id: string | null) => !!id && comments.threads.some((t) => t.id === id);
    if (repinning && (repinning !== openThread || !exists(repinning))) setRepinning(null);
    if (openThread && !exists(openThread)) setOpenThread(null);
    if (floating && !exists(floating.id)) setFloating(null);
  }, [openThread, repinning, floating, comments.threads]);

  // A pin being written (or moved) goes when the Comment tool does; picking the tool shows the threads.
  useEffect(() => {
    if (tool === 'comment') setPanelView('comments');
    else {
      setDraft(null);
      setRepinning(null);
    }
  }, [tool, setPanelView]);

  /** A click with the Comment tool: moves the thread being re-pinned there, or starts a new one. */
  const placeComment = (anchor: CommentAnchor, at: { x: number; y: number }, breakpoint?: string, frameId?: string) => {
    setFloating(null);
    if (repinning) {
      const id = repinning;
      setRepinning(null);
      setTool('inspect');
      setOpenThread(id);
      setCommentError('');
      comments.move(id, anchor, breakpoint).catch((err: Error) => setCommentError(`Couldn’t move it: ${err.message}`));
      return;
    }
    setOpenThread(null);
    setDraft({ anchor, breakpoint, at, frameId: frameId ?? null });
  };

  /** Start writing a comment where the Comment tool clicked in a screen: on an element, or on the screen itself. */
  const startComment = (frameId: string, x: number, y: number, element: ElementSnapshot | null) => {
    const frame = frames.find((f) => f.id === frameId);
    if (!frame) return;
    const size = sizeOf(frame, sizes);
    const anchor: CommentAnchor = element
      ? {
          kind: 'element',
          page: element.page,
          selector: element.selector,
          text: element.text,
          html: element.html,
          offset: offsetIn(element.rect, x, y),
        }
      : { kind: 'screen', page: frame.path, offset: offsetIn({ x: 0, y: 0, ...size }, x, y) };
    placeComment(anchor, { x: frame.x + x, y: frame.y + y }, deviceOf(frame).name, frameId);
  };

  /** Open a thread from the panel, bringing its pin into view (on the active screen, if it's there). */
  const openFromList = (id: string | null) => {
    setFloating(null);
    setOpenThread(id);
    setCommentError('');
    if (!id) return;
    // Read now, not from the last render: pins move as pages scroll without re-rendering the shell.
    const now = placePins(comments.threads, frames, sizes, connected, pinRects.get());
    const spots = now.spots.filter((s) => s.thread.id === id);
    const spot = spots.find((s) => s.frameId === opts.activeFrame?.id) ?? spots[0];
    if (!spot) return;
    const v = camera.fitting({ x: spot.x - 240, y: spot.y - 180, width: 480, height: 360 }, camera.getView().z);
    if (v) camera.animateTo(v);
  };

  const repin = (id: string | null) => {
    setRepinning(id);
    if (id) setTool('comment');
  };

  const postComment = async (body: string) => {
    if (!draft) return;
    const thread = await comments.create(draft.anchor, body, draft.breakpoint);
    setDraft(null);
    if (thread) setFloating({ id: thread.id, frameId: draft.frameId });
  };

  /** Esc: close whichever is on top. Returns false when there was nothing to close. */
  const dismiss = (): boolean => {
    if (draft) setDraft(null);
    else if (repinning) setRepinning(null);
    else if (floating) setFloating(null);
    else if (openThread) setOpenThread(null);
    else return false;
    return true;
  };

  return {
    openThread,
    floating,
    draft,
    repinning,
    commentError,
    pinRects,
    pins: placePins(comments.threads, frames, sizes, connected, pinRects.get()),
    placeComment,
    startComment,
    openFromList,
    repin,
    postComment,
    dismiss,
    cancelDraft: () => setDraft(null),
    closeFloating: () => setFloating(null),
    openFloating: (id: string, frameId: string | null) => {
      setOpenThread(null);
      setFloating({ id, frameId });
    },
    /** A new page load follows its pins afresh. */
    pageLoaded: (frameId: string) => {
      delete tracked.current[frameId];
      pinRects.set(frameId, null);
    },
  };
}
