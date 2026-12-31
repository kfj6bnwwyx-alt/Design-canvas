import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import type { Board } from '../model/board.ts';
import type { BoardFix } from '../model/boardChanges.ts';
import { boardText } from '../model/boardParse.ts';
import type { Adopted } from '../model/outsideBoard.ts';
import { holdBoard, openBoard, releaseHeldBoard, saveBoard } from './boardStore.ts';
import { saveNotice } from './saveNotice.ts';
import { useBoardMerge } from './useBoardMerge.ts';
import { useLatest } from './useLatest.ts';
import { useOutsideBoard } from './useOutsideBoard.ts';
import { useSaveRetry } from './useSaveRetry.ts';

const SAVE_DELAY = 300;

/** A change the server made to this tab's last save, numbered so each is taken once. */
export interface ServerFixed {
  fix: BoardFix;
  n: number;
}

/** A save the server held back because the project's board is newer: what the person can do about it. */
export interface SaveConflict {
  /** Drop this tab's changes and open the project's board. */
  reload: () => void;
  /** Save this tab's board over the project's. */
  keepMine: () => void;
  /** Merge the two, this tab's value winning where they clash; null when they can't be merged. */
  keepBoth: (() => void) | null;
  /** How many things were changed in both. */
  things: number;
}

/** What to tell the person once the other side's changes were merged into this tab's board, and how to dismiss it. */
export interface MergedNotice {
  text: string;
  dismiss: () => void;
}

/**
 * The board for one target app, loaded from and saved to `.canvas/board.json` in the project, the last change the
 * server made to what was sent, for undo's history to adopt, and what to tell the person while saves keep failing.
 */
export function useSavedBoard(
  target: string | null,
  project: string | null = null,
): [
  Board | null,
  Dispatch<SetStateAction<Board | null>>,
  ServerFixed | null,
  SaveConflict | null,
  Adopted | null,
  string | null,
  MergedNotice | null,
] {
  const [board, setBoard] = useState<Board | null>(null);
  const [fixed, setFixed] = useState<ServerFixed | null>(null);
  // The person chose to keep this tab's board: the next save goes over the project's.
  const keeping = useRef(false);
  // What the project's .canvas/board.json holds, as far as we know: unchanged boards aren't written,
  // so opening the canvas alone leaves no .canvas/ in the project.
  const savedText = useRef<string | null>(null);
  // What will be there once what's on its way lands: going back to an earlier board while a save is out still needs one.
  const queuedText = useRef<string | null>(null);
  const sending = useRef<Promise<void>>(Promise.resolve());
  // The server's stamp on the project's board, which a held change is on top of.
  const base = useRef<number | null>(null);
  // The project's board at that stamp: what this tab's changes and another's are merged from.
  const baseBoard = useRef<Board | null>(null);
  const latest = useLatest(board);
  const { due, streak, failed, landed } = useSaveRetry();
  const merging = useBoardMerge({ latest, base, baseBoard, savedText, queuedText, setBoard });
  // The project's board is newer than the one this tab loaded, and the two clash: saving waits for the person's choice.
  const conflicted = merging.asked !== null;
  // `send` must stay the same function across renders, or the save's pause would start over with each one.
  const mergingNow = useLatest(merging);

  useEffect(() => {
    if (!target) return;
    let current = true;
    // Another board: the last one's failed saves aren't this one's.
    landed();
    openBoard(target, project).then(({ board: opened, held, base: stamp, saved }) => {
      if (!current) return;
      base.current = stamp;
      baseBoard.current = saved;
      savedText.current = held ? null : boardText(opened);
      queuedText.current = savedText.current;
      setBoard(opened);
    });
    return () => {
      current = false;
    };
  }, [target, project, landed]);

  // A tab that missed a save adopts what the server kept (a document's name, a hide) and saves again; undo's history
  // adopts it too (`fixed`), so no step can send it away.
  const adopt = useCallback((fix: BoardFix) => {
    setBoard((b) => b && fix(b));
    setFixed((last) => ({ fix, n: (last?.n ?? 0) + 1 }));
  }, []);

  /** A save landed: the project now holds what was sent, on the server's stamp. */
  const landedAs = useCallback(
    (to: string, sent: Board, text: string, stamp: number, fix: BoardFix | null) => {
      landed();
      mergingNow.current.landed();
      keeping.current = false;
      base.current = stamp;
      baseBoard.current = fix ? fix(sent) : sent;
      savedText.current = text;
      if (latest.current && boardText(latest.current) === text) releaseHeldBoard(to, project);
    },
    [latest, project, landed, mergingNow],
  );

  /** Send one board, and keep track of what the project now holds. */
  const send = useCallback(
    async (to: string, sent: Board, text: string) => {
      const { stamp, fix, conflict, held } = await saveBoard(
        to,
        project,
        sent,
        base.current,
        keeping.current,
        baseBoard.current,
      );
      if (fix) adopt(fix);
      if (conflict !== null) {
        // The server answered: another board is newer. Merged, or the person chooses; either way it's no longer a
        // save that keeps failing.
        await mergingNow.current.refused();
        landed();
      }
      if (stamp !== null) return landedAs(to, sent, text, stamp, fix);
      // Didn't land: pagehide holds this one, and it's sent again after a wait (or sooner, with the next change).
      if (queuedText.current === text) queuedText.current = savedText.current;
      if (conflict === null) failed(held);
    },
    [adopt, project, failed, landed, mergingNow, landedAs],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `due` only asks the effect to run again, for a save that failed
  useEffect(() => {
    if (!target || !board || conflicted) return;
    const text = boardText(board);
    if (text === queuedText.current) return;
    const t = setTimeout(() => {
      queuedText.current = text;
      // One at a time, in order, so an older board can't land after a newer one.
      sending.current = sending.current.then(() => send(target, board, text));
    }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, board, send, conflicted, due]);

  // On reload or close, browser storage holds a change not sent yet, and the next load sends it:
  // a request might not finish as the page goes, and could lose a race with the reload's own read.
  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (latest.current && boardText(latest.current) !== savedText.current)
        holdBoard(target, project, latest.current, base.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest, project]);

  // A pull or an edit by hand: taken when nothing here is unsaved, else merged in, or the same choice as a newer save.
  useOutsideBoard({
    target,
    project,
    latest,
    base,
    savedText,
    queuedText,
    baseBoard,
    setBoard,
    adopt: merging.adopt,
    merge: merging.merge,
    ask: merging.ask,
  });

  const conflict = conflicted
    ? {
        reload: () => {
          if (target) releaseHeldBoard(target, project);
          window.location.reload();
        },
        keepMine: () => {
          keeping.current = true;
          merging.clearAsked();
        },
        keepBoth: merging.asked?.canMerge ? () => void merging.keepBoth() : null,
        things: merging.asked?.things ?? 0,
      }
    : null;
  // Asked only while saves are failing: whether this board still differs from the project's, with nobody to choose.
  const waiting = () => !conflicted && !!board && boardText(board) !== savedText.current;
  const notice = streak.failures ? saveNotice(streak.failures, streak.held, waiting()) : null;
  const added = merging.added
    ? { text: "Another tab's changes were added to this board.", dismiss: merging.dismissAdded }
    : null;
  return [board, setBoard, fixed, conflict, merging.adopted, notice, added];
}
