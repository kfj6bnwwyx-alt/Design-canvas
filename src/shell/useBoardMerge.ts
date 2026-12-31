import { type MutableRefObject, type RefObject, useCallback, useRef, useState } from 'react';
import type { Board } from '../model/board.ts';
import { boardText } from '../model/boardParse.ts';
import type { Adopted } from '../model/outsideBoard.ts';
import { MAX_MERGES, resolveMerge } from '../model/resolveMerge.ts';
import { fetchSaved } from './boardStore.ts';

/** What `useSavedBoard` keeps track of, which a merge has to agree with. */
export interface MergeTracks {
  latest: RefObject<Board | null>;
  /** The stamp of the project's board this tab built on, and that board itself: what a merge starts from. */
  base: MutableRefObject<number | null>;
  baseBoard: MutableRefObject<Board | null>;
  savedText: MutableRefObject<string | null>;
  queuedText: MutableRefObject<string | null>;
  setBoard: (board: Board) => void;
}

/** The project's board as the server holds it now. */
export interface Saved {
  board: Board;
  savedAt: number;
}

/** The person is asked: how many things clash, and whether *Keep both* could settle it. */
export interface Asked {
  things: number;
  canMerge: boolean;
}

export const NOT_MERGEABLE: Asked = { things: 0, canMerge: false };

const fetchedBoard = async (): Promise<Saved | null> => {
  const { board, savedAt } = await fetchSaved();
  return board && savedAt !== null ? { board, savedAt } : null;
};

/**
 * Merging this tab's changes into a board saved elsewhere (`boardMerge.ts`), for a save the server held back and for a
 * board that changed outside while this tab had changes of its own. Without a clash the merged board is taken and
 * saved on the new stamp, with the other side's change carried into undo and a line saying so; with one the person is
 * asked, and *Keep both* merges with this tab's value winning where they clash.
 */
export function useBoardMerge(t: MergeTracks) {
  const [adopted, setAdopted] = useState<Adopted | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [added, setAdded] = useState(false);
  // Merged saves refused in a row: a board that keeps moving on is the person's to settle.
  const tries = useRef(0);

  const adopt = useCallback((board: Board, carriedFrom: Board | null) => {
    setAdopted((last) => ({ board, carriedFrom, n: (last?.n ?? 0) + 1 }));
  }, []);

  /** Take a merged board over `theirs` as this tab's own: saved next, on theirs' stamp. */
  const take = (merged: Board, theirs: Saved, mine: Board) => {
    t.base.current = theirs.savedAt;
    t.baseBoard.current = theirs.board;
    t.savedText.current = boardText(theirs.board);
    t.queuedText.current = t.savedText.current;
    t.setBoard(merged);
    adopt(merged, mine);
    setAsked(null);
    setAdded(true);
  };

  /** Merge into `theirs`; false when the person is asked instead (and what they are asked is set). */
  const merge = (theirs: Saved, mine: Board, keepMine = false): boolean => {
    const out = resolveMerge(t.baseBoard.current, mine, theirs.board, keepMine);
    if (out.kind === 'ask') {
      setAsked(out);
      return false;
    }
    take(out.board, theirs, mine);
    return true;
  };

  /** A save built on an older board was held back: merge into the newer one, a few times at most. */
  const refused = async (): Promise<boolean> => {
    const [theirs, mine] = [await fetchedBoard(), t.latest.current];
    if (!theirs || !mine) {
      setAsked(NOT_MERGEABLE);
      return false;
    }
    if (tries.current >= MAX_MERGES) {
      setAsked({ things: 0, canMerge: true });
      return false;
    }
    tries.current += 1;
    return merge(theirs, mine);
  };

  const keepBoth = async () => {
    const [theirs, mine] = [await fetchedBoard(), t.latest.current];
    if (theirs && mine) merge(theirs, mine, true);
  };

  return {
    adopted,
    adopt,
    asked,
    ask: useCallback(() => setAsked((was) => was ?? NOT_MERGEABLE), []),
    clearAsked: useCallback(() => setAsked(null), []),
    added,
    dismissAdded: useCallback(() => setAdded(false), []),
    merge,
    refused,
    keepBoth,
    landed: useCallback(() => {
      tries.current = 0;
    }, []),
  };
}
