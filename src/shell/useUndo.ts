import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board } from '../model/board.ts';
import { boardText } from '../model/boardParse.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { type History, record, rewrite, startHistory, stepBack, stepForward, stepToChange } from '../model/history.ts';
import { joinWindow } from './joinWindow.ts';
import { useLatest } from './useLatest.ts';

/** Everything undo can put back. */
export interface Snapshot {
  board: Board;
  edits: TrackedEdit[];
  /** The text of drafts changed on the canvas, by draft. */
  drafts: Record<string, string>;
  /** Screens whose address a page moved by itself from this step on (pageMoves.ts). */
  runStarts?: string[];
}

/** A pause this long ends a step, so a burst of changes (arrowing a value, typing a note) undoes as one. */
const SETTLE = 400;

const same = (a: Snapshot, b: Snapshot) =>
  a.edits === b.edits && a.drafts === b.drafts && (a.board === b.board || boardText(a.board) === boardText(b.board));

/** Whether two steps would look and be the same, whatever their parts are made of. */
function alike(a: Snapshot, b: Snapshot): boolean {
  if (same(a, b)) return true;
  if (boardText(a.board) !== boardText(b.board)) return false;
  return JSON.stringify([a.edits, a.drafts]) === JSON.stringify([b.edits, b.drafts]);
}

const back = (h: History<Snapshot>) => stepToChange(h, stepBack, alike);
const forward = (h: History<Snapshot>) => stepToChange(h, stepForward, alike);

export interface UndoApi {
  /** End the current step: something separate from it is about to change. */
  checkpoint: () => void;
  /**
   * A person is about to change `subject`: a property of an element, or a token. A change of something else ends the
   * step before it, however quick; changes of the same thing join. What is said at once (one field changing two
   * properties) goes by the first of it.
   */
  changing: (subject: string) => void;
  /** Like `checkpoint`, for what Claude does: changes it makes within a few seconds of each other are one step. */
  claudeCheckpoint: () => void;
  /** Someone pressed or typed, in a screen's page or on the board: what Claude did before it is a step of its own. */
  personActed: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Change every step the same way, for something undo can't take back (a document's file renamed). */
  rewrite: (change: (s: Snapshot) => Snapshot) => void;
  /** Change the history as a whole, for something that touches some steps and not others. */
  reshape: (change: (h: History<Snapshot>) => History<Snapshot>) => void;
}

/** `changing` of `UndoApi`: ends the step when what a person changes is no longer what they changed last. */
function useSubjects(settle: () => void) {
  const last = useRef<string | null>(null);
  const told = useRef(false);
  return useCallback(
    (subject: string) => {
      if (told.current) return;
      told.current = true;
      queueMicrotask(() => {
        told.current = false;
      });
      if (last.current !== subject) settle();
      last.current = subject;
    },
    [settle],
  );
}

/**
 * Undo and redo for what's on the canvas. It watches the state rather than each way of changing it, so anything new
 * that changes the board or edits can be undone without touching this. `restore` makes a snapshot the current state.
 */
export function useUndo(
  current: Snapshot | null,
  restore: (to: Snapshot, from: Snapshot, undoing: boolean) => void,
): UndoApi {
  const history = useRef<History<Snapshot> | null>(null);
  const latest = useLatest(current);
  const [steps, setSteps] = useState({ back: false, forward: false });
  const dragging = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const joining = useRef(joinWindow());

  const show = useCallback((h: History<Snapshot>) => {
    history.current = h;
    setSteps({ back: back(h) !== h, forward: forward(h) !== h });
  }, []);

  /** Take in what's changed since the last step, if anything has. */
  const settle = useCallback(() => {
    joining.current.close();
    clearTimeout(timer.current);
    timer.current = undefined;
    const h = history.current;
    const now = latest.current;
    if (h && now && !same(h.present, now)) show(record(h, now));
  }, [show, latest]);

  useEffect(() => {
    if (!current) return;
    if (!history.current) history.current = startHistory(current);
    if (same(history.current.present, current)) return;
    clearTimeout(timer.current);
    const settleLater = (after: number) => {
      timer.current = setTimeout(() => {
        // Claude's changes stay one step while its window is open; a drag can pause without being over.
        const wait = joining.current.remaining(Date.now());
        if (wait > 0) settleLater(wait);
        else if (!dragging.current) settle();
      }, after);
    };
    settleLater(SETTLE);
    return () => clearTimeout(timer.current);
  }, [current, settle]);

  const changing = useSubjects(settle);

  // A key is a person's doing too: what Claude did before it is a step of its own, not one with what the key does.
  const personActed = useCallback(() => {
    if (joining.current.isOpen(Date.now())) settle();
  }, [settle]);

  useEffect(() => {
    // Pressing starts something new, so what came before is a step of its own, however quick.
    const down = () => {
      settle();
      dragging.current = true;
    };
    const up = () => {
      dragging.current = false;
      if (history.current && latest.current && !same(history.current.present, latest.current)) {
        clearTimeout(timer.current);
        timer.current = setTimeout(settle, SETTLE);
      }
    };
    window.addEventListener('keydown', personActed, true);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('keydown', personActed, true);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [settle, personActed, latest]);

  const go = (step: (h: History<Snapshot>) => History<Snapshot>, undoing: boolean) => {
    settle();
    const h = history.current;
    if (!h) return;
    const next = step(h);
    if (next === h) return;
    show(next);
    restore(next.present, h.present, undoing);
  };

  const claudeCheckpoint = () => {
    const now = Date.now();
    if (!joining.current.isOpen(now)) settle();
    joining.current.extend(now);
  };

  return {
    checkpoint: settle,
    changing,
    claudeCheckpoint,
    personActed,
    undo: () => go(back, true),
    redo: () => go(forward, false),
    canUndo: steps.back || (!!history.current && !!current && !same(history.current.present, current)),
    canRedo: steps.forward,
    rewrite: (change) => {
      if (history.current) show(rewrite(history.current, change));
    },
    reshape: (change) => {
      if (history.current) show(change(history.current));
    },
  };
}
