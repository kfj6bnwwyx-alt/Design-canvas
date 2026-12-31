// A page that moves itself (a login check that redirects, a link someone followed in Interact) isn't something a
// person did, so it isn't a step of undo's, and undo never replays it by loading pages again. The screen's address is
// put right in the history instead, the way a measured fit is (placed.ts): the steps that had the screen where it was
// have it where it is now. Only the run of steps around the present that had it there: an earlier step that happens to
// share the address (the screen was on `/`, someone set its Page, the page went Home and on) is where the person left it,
// and undoing the Page goes back to it. The first step of a run it has rewritten is marked, so that a later move can't
// reach back past it into steps that merely look the same.

import type { Board } from '../model/board.ts';
import type { History } from '../model/history.ts';

/** What a step needs for this: its board, and which screens' runs of addresses it begins. */
export interface PagedStep {
  board: Board;
  /** Screens whose address was put right from this step on, so a later move stops here. */
  runStarts?: string[];
}

const addressIn = (s: PagedStep, frameId: string) => s.board.frames.find((f) => f.id === frameId)?.path;

function moved<S extends PagedStep>(s: S, frameId: string, to: string, starts: boolean): S {
  const board = { ...s.board, frames: s.board.frames.map((f) => (f.id === frameId ? { ...f, path: to } : f)) };
  const runStarts = starts ? [...new Set([...(s.runStarts ?? []), frameId])] : s.runStarts;
  return { ...s, board, ...(runStarts && { runStarts }) };
}

/** The steps back from the present that have the screen at `from`, up to and including one that begins its run. */
function runBack<S extends PagedStep>(past: S[], frameId: string, from: string): number[] {
  const run: number[] = [];
  for (let i = past.length - 1; i >= 0 && addressIn(past[i], frameId) === from; i--) {
    run.push(i);
    if (past[i].runStarts?.includes(frameId)) break;
  }
  return run;
}

/** The steps ahead of the present that have the screen at `from`, up to one that begins a run of its own. */
function runAhead<S extends PagedStep>(future: S[], frameId: string, from: string): number[] {
  const run: number[] = [];
  for (let i = 0; i < future.length && addressIn(future[i], frameId) === from; i++) {
    if (future[i].runStarts?.includes(frameId)) break;
    run.push(i);
  }
  return run;
}

/** The history after a page took a screen from `from` to `to` by itself. */
export function pageMoved<S extends PagedStep>(h: History<S>, frameId: string, from: string, to: string): History<S> {
  if (addressIn(h.present, frameId) !== from) return h;
  const back = h.present.runStarts?.includes(frameId) ? [] : runBack(h.past, frameId, from);
  const ahead = runAhead(h.future, frameId, from);
  const first = back[back.length - 1];
  return {
    past: h.past.map((s, i) => (back.includes(i) ? moved(s, frameId, to, i === first) : s)),
    // The run begins at its oldest step, or at the present when nothing before it was in it.
    present: moved(h.present, frameId, to, back.length === 0),
    future: h.future.map((s, i) => (ahead.includes(i) ? moved(s, frameId, to, false) : s)),
  };
}
