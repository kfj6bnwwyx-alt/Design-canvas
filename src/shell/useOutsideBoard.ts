import { type MutableRefObject, type RefObject, useCallback, useEffect, useState } from 'react';
import type { Board } from '../model/board.ts';
import { boardText } from '../model/boardParse.ts';
import { changedBy, changedStamp, hasUnsaved, outsideAction } from '../model/outsideBoard.ts';
import { type FetchedBoard, fetchSaved, PAGE_ID, releaseHeldBoard } from './boardStore.ts';
import { latestOnly } from './latestOnly.ts';
import { useServerEvent } from './serverEvents.ts';
import type { Saved } from './useBoardMerge.ts';
import { useLatest } from './useLatest.ts';

/** What `useSavedBoard` keeps track of, which a board changed outside the canvas has to agree with. */
interface Tracked {
  target: string | null;
  project: string | null;
  latest: RefObject<Board | null>;
  /** The stamp of the project's board this tab built on. */
  base: MutableRefObject<number | null>;
  /** What the project's board holds as far as this tab knows, and what will be there once what's on its way lands. */
  savedText: MutableRefObject<string | null>;
  queuedText: MutableRefObject<string | null>;
  /** The project's board this tab built on, which a merge starts from. */
  baseBoard: MutableRefObject<Board | null>;
  setBoard: (board: Board) => void;
  /** Said when a board was taken: the board, and the one this tab held if another tab's save is what it took. */
  adopt: (board: Board, carriedFrom: Board | null) => void;
  /** Merge this tab's changes into a board saved elsewhere; false when they clash or can't be merged. */
  merge: (theirs: Saved, mine: Board) => boolean;
  /** The person must choose: this tab has changes of its own the new board would overwrite. */
  ask: () => void;
}

/** This tab's changes aren't in the project's board yet: merged in, or the person is asked. */
function settle(t: Tracked, saved: Saved | null, mine: Board | null) {
  if (!(saved && mine && t.merge(saved, mine))) t.ask();
}

/** Take a board nobody here changed. */
function adopt(t: Tracked, board: Board, savedAt: number | null, carriedFrom: Board | null) {
  if (t.target) releaseHeldBoard(t.target, t.project);
  t.base.current = savedAt;
  t.baseBoard.current = board;
  t.savedText.current = boardText(board);
  t.queuedText.current = t.savedText.current;
  t.setBoard(board);
  t.adopt(board, carriedFrom);
}

/** What to do with the project's board as just fetched: take it, merge it with this tab's changes, or nothing. */
function lookedAt(t: Tracked, { board, savedAt, savedBy, byTabs }: FetchedBoard) {
  const mine = t.latest.current;
  const unsaved = !!mine && hasUnsaved(boardText(mine), t.savedText.current, t.queuedText.current);
  const action = outsideAction({ board, savedAt, base: t.base.current, unsaved, savedBy, me: PAGE_ID });
  if (!board || action === 'ignore') return;
  if (action === 'adopt') adopt(t, board, savedAt, byTabs ? mine : null);
  else settle(t, savedAt === null ? null : { board, savedAt }, mine);
}

/**
 * Follow `.canvas/board.json` when something other than the canvas writes it (a `git pull`, an editor): a tab with
 * nothing unsaved takes the new board, and one with changes of its own merges them in, or asks when they clash, so
 * they aren't lost silently. Each board taken is told to `adopt`, for undo's history to start from.
 */
export function useOutsideBoard(t: Tracked): void {
  // Two events close together have their fetches answered in any order: only the latest ask's answer is taken.
  const [begin] = useState(latestOnly);
  const take = () => {
    const latest = begin();
    // Whose saves this tab missed is the server's to say: an announcement tells of the last one only.
    fetchSaved(t.base.current).then((saved) => {
      if (latest()) lookedAt(t, saved);
    });
  };
  const takeNow = useLatest(take);
  useServerEvent(
    'board-changed',
    (data) => {
      // This tab's own save is announced to the others, and it has what it saved.
      if (changedBy(data) === PAGE_ID || changedStamp(data) === t.base.current) return;
      take();
    },
    !!t.target,
  );
  // A tab that was hidden may have missed an announcement: look when it's back in view. A save of its own still on its
  // way is left to its answer, which holds it back if the project's board moved on.
  const enabled = !!t.target;
  const lookAgain = useCallback(() => {
    if (t.queuedText.current === t.savedText.current) takeNow.current();
  }, [t.queuedText, t.savedText, takeNow]);
  // On connecting the server says which board it holds: another than this tab's was saved while the connection was
  // down. Before the board is open there's nothing to compare, and it is on its way.
  useServerEvent(
    'board-now',
    (data) => {
      const savedAt = changedStamp(data);
      if (t.latest.current && savedAt !== null && savedAt !== t.base.current) lookAgain();
    },
    !!t.target,
  );
  useEffect(() => {
    if (!enabled) return;
    const back = () => {
      if (document.visibilityState === 'visible') lookAgain();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [enabled, lookAgain]);
}
