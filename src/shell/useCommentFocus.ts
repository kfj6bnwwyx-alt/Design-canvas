import { useEffect, useState } from 'react';
import type { CommentAnchor, Thread } from '../shared/comment.ts';
import type { Tool } from './Stage.tsx';
import { useLatest } from './useLatest.ts';
import type { PanelsApi } from './usePanels.ts';

/** The comment floating open beside its pin, and the screen whose pin it was. */
export interface FloatingComment {
  id: string;
  frameId: string | null;
}

/** A pin being written. */
export interface CommentDraft {
  anchor: CommentAnchor;
  breakpoint?: string;
  at: { x: number; y: number };
  frameId: string | null;
}

/** Which comment is in hand: the thread open in the panel, one floating by its pin, one being written or re-pinned. */
export function useCommentFocus(
  threads: Thread[],
  tool: Tool,
  { commentToolOn, commentToolOff }: Pick<PanelsApi, 'commentToolOn' | 'commentToolOff'>,
) {
  const [openThread, setOpenThread] = useState<string | null>(null);
  const [floating, setFloating] = useState<FloatingComment | null>(null);
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  // A thread waiting for a click to pin it somewhere new.
  const [repinning, setRepinning] = useState<string | null>(null);

  // Re-pinning belongs to its open thread: leaving it (or the thread going) disarms it, so a
  // later click never moves a thread that's out of sight. A thread deleted elsewhere closes.
  useEffect(() => {
    const exists = (id: string | null) => !!id && threads.some((t) => t.id === id);
    if (repinning && (repinning !== openThread || !exists(repinning))) setRepinning(null);
    if (openThread && !exists(openThread)) setOpenThread(null);
    if (floating && !exists(floating.id)) setFloating(null);
  }, [openThread, repinning, floating, threads]);

  // A pin being written (or moved) goes when the Comment tool does; the panel follows the tool to the threads and
  // back, but stays on a thread that's open. Read as the tool changes: closing one later turns nothing.
  const threadOpen = useLatest(openThread !== null);
  useEffect(() => {
    if (tool === 'comment') commentToolOn();
    else {
      commentToolOff(threadOpen.current);
      setDraft(null);
      setRepinning(null);
    }
  }, [tool, commentToolOn, commentToolOff, threadOpen]);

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
    setOpenThread,
    floating,
    setFloating,
    draft,
    setDraft,
    repinning,
    setRepinning,
    dismiss,
  };
}
