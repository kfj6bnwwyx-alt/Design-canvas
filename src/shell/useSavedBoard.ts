import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';
import type { Board } from './board.ts';
import { boardText } from './boardParse.ts';
import { holdBoard, openBoard, releaseHeldBoard, sendBoard } from './boardStore.ts';
import { useLatest } from './useLatest.ts';

const SAVE_DELAY = 300;

/** The board for one target app, loaded from and saved to `.canvas/board.json` in the project. */
export function useSavedBoard(target: string | null): [Board | null, Dispatch<SetStateAction<Board | null>>] {
  const [board, setBoard] = useState<Board | null>(null);
  // What the project's .canvas/board.json holds, as far as we know: unchanged boards aren't written,
  // so opening the canvas alone leaves no .canvas/ in the project.
  const savedText = useRef<string | null>(null);
  // What will be there once what's on its way lands: going back to an earlier board while a save is out still needs one.
  const queuedText = useRef<string | null>(null);
  const sending = useRef<Promise<void>>(Promise.resolve());
  // The server's stamp on the project's board, which a held change is on top of.
  const base = useRef<number | null>(null);
  const latest = useLatest(board);

  useEffect(() => {
    if (!target) return;
    let current = true;
    openBoard(target).then(({ board: opened, held, base: stamp }) => {
      if (!current) return;
      base.current = stamp;
      savedText.current = held ? null : boardText(opened);
      queuedText.current = savedText.current;
      setBoard(opened);
    });
    return () => {
      current = false;
    };
  }, [target]);

  useEffect(() => {
    if (!target || !board) return;
    const text = boardText(board);
    if (text === queuedText.current) return;
    const t = setTimeout(() => {
      queuedText.current = text;
      // One at a time, in order, so an older board can't land after a newer one.
      sending.current = sending.current.then(async () => {
        const stamp = await sendBoard(target, board, base.current);
        if (stamp === null) {
          // Didn't land: the next change tries again, and pagehide holds this one.
          if (queuedText.current === text) queuedText.current = savedText.current;
          return;
        }
        base.current = stamp;
        savedText.current = text;
        if (latest.current && boardText(latest.current) === text) releaseHeldBoard(target);
      });
    }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, board, latest]);

  // On reload or close, browser storage holds a change not sent yet, and the next load sends it:
  // a request might not finish as the page goes, and could lose a race with the reload's own read.
  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (latest.current && boardText(latest.current) !== savedText.current)
        holdBoard(target, latest.current, base.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest]);

  return [board, setBoard];
}
