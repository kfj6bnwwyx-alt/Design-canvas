import { useState } from 'react';
import { type Connector, type Doc, deviceOf, type FrameModel, sizeOf } from '../model/board.ts';
import type { Size } from '../model/viewport.ts';
import type { CommentAnchor } from '../shared/comment.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { useCommentLetGo } from './commentLetGo.ts';
import { useDescribeAgain } from './describeAgain.ts';
import { isOnHiddenDoc } from './docThreads.ts';
import { clickedAnchor, type PinRectStore, type PlacedPins, placePins, spotToShow } from './pins.ts';
import type { Tool } from './Stage.tsx';
import type { CameraApi } from './useCamera.ts';
import { type CommentDraft, type FloatingComment, useCommentFocus } from './useCommentFocus.ts';
import type { CommentsApi } from './useComments.ts';
import type { Described } from './useDescribe.ts';
import type { PanelsApi } from './usePanels.ts';
import { usePinTracking } from './usePinTracking.ts';

const NO_FRAMES: FrameModel[] = [];
const NO_LINES: Connector[] = [];

interface Options {
  frames: FrameModel[] | undefined;
  docs?: Doc[];
  /** The board's lines, whose ends on elements are followed with the pins. */
  connectors?: Connector[];
  sizes: Record<string, Size>;
  connected: Record<string, boolean>;
  /** Screens whose pins are followed in their last-seen snapshot (`connected` counts them). */
  reading?: Record<string, boolean>;
  activeFrame: FrameModel | undefined;
  comments: Pick<CommentsApi, 'create' | 'describeAgain' | 'move' | 'threads'>;
  camera: Pick<CameraApi, 'animateTo' | 'fitting' | 'getView'>;
  inspectors: Inspectors;
  /** The element Claude is working on in each screen, followed with the pins. */
  agentMarks?: Record<string, string | null>;
  tool: Tool;
  setTool: (tool: Tool) => void;
  panels: Pick<PanelsApi, 'showRight' | 'commentToolOn' | 'commented' | 'commentToolOff'>;
}

export interface CommentFlowApi {
  /** The thread open in the panel. */
  openThread: string | null;
  floating: FloatingComment | null;
  draft: CommentDraft | null;
  /** A thread waiting for a click to pin it somewhere new. */
  repinning: string | null;
  /** A comment change that failed out of view (re-pinning), shown in the Comments panel. */
  commentError: string;
  pinRects: PinRectStore;
  /** The screens whose pins are followed: those with a connected page, and those whose snapshot can be inspected. */
  pinnable: Record<string, boolean>;
  pins: PlacedPins;
  /** A click with the Comment tool: moves the thread being re-pinned there, or starts a new one. */
  placeComment: (anchor: CommentAnchor, at: { x: number; y: number }, breakpoint?: string, frameId?: string) => void;
  /** Start writing a comment where the Comment tool clicked in a screen: on an element, or on the screen itself. */
  startComment: (frameId: string, x: number, y: number, element: ElementSnapshot | null) => void;
  /** Open a thread from the panel, bringing its pin into view (on the active screen, if it's there). */
  openFromList: (id: string | null) => void;
  repin: (id: string | null) => void;
  postComment: (body: string) => Promise<void>;
  /** A comment on a whole document, written in the document. */
  commentOnDoc: (card: Pick<Doc, 'slug' | 'hiddenFromAI'>, body: string) => Promise<unknown>;
  docFilter: DocFilter | null;
  /** List only the threads on a card's document in the panel, or all of them again (null). */
  showOnDoc: (cardId: string | null) => void;
  /** The panel has put the focus on the filter just asked for. */
  docFilterShown: () => void;
  /** Esc: close whichever is on top. Returns false when there was nothing to close. */
  dismiss: () => boolean;
  cancelDraft: () => void;
  closeFloating: () => void;
  openFloating: (id: string, frameId: string | null) => void;
  /** A screen's answer about the element of a thread just opened. */
  onDescribed: (msg: Described, frameId: string) => void;
  /** A new page load follows its pins afresh. */
  pageLoaded: (frameId: string) => void;
  /** A new load of a screen's snapshot is told its pins again, the ones drawn standing meanwhile. */
  followAgain: (frameId: string) => void;
}

/** The Comments panel listing only one document's threads, by its card, whose file can be renamed meanwhile. */
export interface DocFilter {
  cardId: string;
  /** Just asked for, from the document: the panel takes the focus. */
  fresh: boolean;
}

/** Writing, opening and moving comments: the thread open in the panel, a pin being written, and where pins are. */
export function useCommentFlow(opts: Options): CommentFlowApi {
  const { sizes, connected, comments, camera, inspectors, tool, setTool, panels } = opts;
  const frames = opts.frames ?? NO_FRAMES;
  const focus = useCommentFocus(comments.threads, tool, panels);
  const { openThread, setOpenThread, floating, setFloating, draft, setDraft, repinning, setRepinning } = focus;
  const [commentError, setCommentError] = useState('');
  const [docFilter, setDocFilter] = useState<DocFilter | null>(null);
  const openId = floating?.id ?? openThread;
  const { pinRects, pageLoaded, followAgain } = usePinTracking({
    frames,
    connected,
    reading: opts.reading,
    threads: comments.threads,
    connectors: opts.connectors ?? NO_LINES,
    openId,
    inspectors,
    agentMarks: opts.agentMarks,
  });
  const again = useDescribeAgain({
    frames,
    connected,
    reading: opts.reading,
    threads: comments.threads,
    inspectors,
    save: comments.describeAgain,
  });
  const placed = () => placePins(comments.threads, frames, sizes, connected, pinRects.get(), opts.docs);

  // A comment in hand is let go by a press elsewhere, as a selection is. One being written or moved is not: the press
  // is what places it.
  useCommentLetGo(!!openId && !draft && !repinning && tool !== 'comment', () => {
    setFloating(null);
    setOpenThread(null);
  });

  const placeComment: CommentFlowApi['placeComment'] = (anchor, at, breakpoint, frameId) => {
    setFloating(null);
    panels.commented();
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

  return {
    openThread,
    floating,
    draft,
    repinning,
    commentError,
    pinRects,
    pinnable: connected,
    pins: placed(),
    placeComment,
    startComment: (frameId, x, y, element) => {
      const frame = frames.find((f) => f.id === frameId);
      if (!frame) return;
      const anchor = clickedAnchor(frame, sizeOf(frame, sizes), x, y, element);
      placeComment(anchor, { x: frame.x + x, y: frame.y + y }, deviceOf(frame).name, frameId);
    },
    openFromList: (id) => {
      setFloating(null);
      setOpenThread(id);
      setCommentError('');
      again.opened(id);
      // Read now, not from the last render: pins move as pages scroll without re-rendering the shell.
      const spot = id && spotToShow(placed().spots, id, opts.activeFrame?.id);
      if (!spot) return;
      const v = camera.fitting({ x: spot.x - 240, y: spot.y - 180, width: 480, height: 360 }, camera.getView().z);
      if (v) camera.animateTo(v);
    },
    repin: (id) => {
      setRepinning(id);
      if (id) setTool('comment');
    },
    postComment: async (body) => {
      if (!draft) return;
      const thread = await comments.create(draft.anchor, body, {
        breakpoint: draft.breakpoint,
        hidden: isOnHiddenDoc(draft.anchor, opts.docs ?? []),
      });
      setDraft(null);
      if (thread) setFloating({ id: thread.id, frameId: draft.frameId });
    },
    commentOnDoc: ({ slug, hiddenFromAI }, body) =>
      comments.create({ kind: 'doc', slug }, body, { hidden: hiddenFromAI }),
    docFilter,
    showOnDoc: (cardId) => {
      setDocFilter(cardId === null ? null : { cardId, fresh: true });
      if (cardId === null) return;
      setFloating(null);
      setOpenThread(null);
      panels.showRight('comments');
    },
    docFilterShown: () => setDocFilter((f) => f && { ...f, fresh: false }),
    dismiss: focus.dismiss,
    cancelDraft: () => setDraft(null),
    closeFloating: () => setFloating(null),
    openFloating: (id, frameId) => {
      setOpenThread(null);
      setFloating({ id, frameId });
      again.opened(id);
    },
    onDescribed: again.onDescribed,
    pageLoaded,
    followAgain,
  };
}
