import { type MutableRefObject, type RefObject, useEffect, useState } from 'react';
import type { Board } from './board.ts';
import { boardText } from './boardParse.ts';
import { fetchSaved, PAGE_ID, releaseHeldBoard } from './boardStore.ts';
import { latestOnly } from './latestOnly.ts';
import { type Adopted, changedBy, changedStamp, outsideAction } from './outsideBoard.ts';
import { useServerEvent } from './serverEvents.ts';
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
  setBoard: (board: Board) => void;
  /** The person must choose: this tab has changes of its own the new board would overwrite. */
  ask: () => void;
}

/**
 * Follow `.canvas/board.json` when something other than the canvas writes it (a `git pull`, an editor): a tab with
 * nothing unsaved takes the new board, and one with changes of its own asks, so they aren't lost silently. Returns the
 * last board taken, for undo's history to start from.
 */
export function useOutsideBoard(t: Tracked): Adopted | null {
  const [adopted, setAdopted] = useState<Adopted | null>(null);
  // Two events close together have their fetches answered in any order: only the latest ask's answer is taken.
  const [begin] = useState(latestOnly);
  const take = (byTab: boolean) => {
    const latest = begin();
    fetchSaved().then(({ board, savedAt, savedBy }) => {
      if (!latest()) return;
      const mine = t.latest.current;
      const unsaved =
        !!mine && (boardText(mine) !== t.savedText.current || t.queuedText.current !== t.savedText.current);
      const action = outsideAction({ board, savedAt, base: t.base.current, unsaved, savedBy, me: PAGE_ID });
      if (action === 'ask') t.ask();
      if (action !== 'adopt' || !board) return;
      if (t.target) releaseHeldBoard(t.target, t.project);
      t.base.current = savedAt;
      t.savedText.current = boardText(board);
      t.queuedText.current = t.savedText.current;
      t.setBoard(board);
      setAdopted((last) => ({ board, carriedFrom: byTab ? mine : null, n: (last?.n ?? 0) + 1 }));
    });
  };
  const takeNow = useLatest(take);
  useServerEvent(
    'board-changed',
    (data) => {
      // This tab's own save is announced to the others, and it has what it saved.
      if (changedBy(data) === PAGE_ID || changedStamp(data) === t.base.current) return;
      take(changedBy(data) !== null);
    },
    !!t.target,
  );
  // A tab that was hidden may have missed an announcement: look when it's back in view. A save of its own still on its
  // way is left to its answer, which holds it back if the project's board moved on.
  const enabled = !!t.target;
  useEffect(() => {
    if (!enabled) return;
    const back = () => {
      if (document.visibilityState === 'visible' && t.queuedText.current === t.savedText.current)
        takeNow.current(false);
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [enabled, t.queuedText, t.savedText, takeNow]);
  return adopted;
}
