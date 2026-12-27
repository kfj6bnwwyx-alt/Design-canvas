// The viewer's keys: the canvas's own for zoom, Escape and moving through an element's parents (shared/input.ts), with
// 0 and 1 as plain-key shortcuts for 100% and fit, since the shell's ⇧0 and ⇧1 are awkward with nothing to type into.
// P steps through the screens, and the tools are V (inspect), I (look) and C (comment), as on the canvas, where using a screen is Interact: a screen's
// inspector forwards a key as the shell's action for it, so a forwarded key reads back here the same as one pressed
// on the board.

import { type Action, type KeyLike, matchShortcut } from '../shared/input.ts';

export type ViewerKey =
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-100'
  | 'zoom-fit'
  | 'leave'
  | 'look'
  | 'inspect'
  | 'comment'
  | 'select-parent'
  | 'select-child'
  | 'copy-name'
  | 'step-through';

/** The shell's action for each key the viewer has, as the key that sends it means here. */
const ACTIONS: Partial<Record<Action, ViewerKey>> = {
  'zoom-in': 'zoom-in',
  'zoom-out': 'zoom-out',
  'zoom-100': 'zoom-100',
  'zoom-fit': 'zoom-fit',
  deselect: 'leave',
  // The shell's names for the tools, as the canvas has them: V inspects, and I is Interact, which is looking here.
  'tool-inspect': 'inspect',
  'tool-interact': 'look',
  'tool-comment': 'comment',
  'select-parent': 'select-parent',
  'select-child': 'select-child',
  'copy-name': 'copy-name',
  'step-through': 'step-through',
};

/** What a shell action means on the board, if anything. */
export const keyOfAction = (action: Action): ViewerKey | null => ACTIONS[action] ?? null;

/**
 * The tools and stepping: a page's script could send their keys as well as a person, so only the board's own keys
 * choose a tool or start stepping.
 */
const BOARD_KEYS: ReadonlySet<ViewerKey> = new Set<ViewerKey>(['look', 'inspect', 'comment', 'step-through']);

/** The step's own listener has these two while stepping (shell/stepKeys.ts). */
const STEP_KEYS: ReadonlySet<ViewerKey> = new Set<ViewerKey>(['leave', 'step-through']);

/**
 * What becomes of a key pressed on the board: run as usual, left for the step, or nothing. An open document keeps its
 * keys, so Esc closes it and not the step.
 */
export function boardKeyRuns(key: ViewerKey, stepping: boolean, docOpen: boolean): 'run' | 'step' | 'nothing' {
  if (!stepping || docOpen) return 'run';
  return STEP_KEYS.has(key) ? 'step' : 'nothing';
}

/** What a shortcut forwarded from a screen does on the board, if anything: never a change of tool or of mode. */
export function keyOfScreenAction(action: Action): ViewerKey | null {
  const key = keyOfAction(action);
  return key && !BOARD_KEYS.has(key) ? key : null;
}

export function viewerKey(e: KeyLike): ViewerKey | null {
  if (!(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)) {
    if (e.key === '0') return 'zoom-100';
    if (e.key === '1') return 'zoom-fit';
  }
  const action = matchShortcut(e);
  return action ? keyOfAction(action) : null;
}
