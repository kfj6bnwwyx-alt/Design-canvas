import type { Action } from '../shared/input.ts';

/**
 * What a screen may ask for without a key behind it, as these only change the view. It's this way round so that a new
 * shortcut has to be shown safe before a page's script can run it.
 */
const VIEW_ONLY: ReadonlySet<Action> = new Set<Action>([
  'tool-inspect',
  'tool-hand',
  'tool-interact',
  'tool-comment',
  'tool-connect',
  'tool-draw',
  'zoom-in',
  'zoom-out',
  'zoom-100',
  'zoom-fit',
  'zoom-selection',
  'deselect',
  'select-parent',
  'select-child',
  'toggle-ui',
  'toggle-outline',
  'step-through',
  'help',
]);

/** How long a click or key counts as someone being there: a browser's, give or take. */
const ACTIVITY_LASTS = 5000;
/** A held key's worth of saving things, and no faster, so a page can't fill the folder while someone's there. */
const BETWEEN_SAVES = 500;

export interface FrameGate {
  /** The shell's own click or key, which isn't one in a screen though it counts as activity all the same. */
  ownInput: () => void;
  /** Whether to run a shortcut a screen sent. */
  mayRun: (action: Action) => boolean;
}

/**
 * A page's scripts can send anything the inspector can, so a shortcut that writes files, changes the board or the
 * clipboard, or takes anything back needs someone to have just pressed a key in a screen, which a script can't fake.
 * What the browser says lasts a few seconds from any click or key, though, so a page could keep sending and have one
 * get through: this rules out the shell's own, and spaces out the rest. A page can still act just after a click in its
 * own screen, on the board's things and within undo's reach (docs/gaps.md).
 */
export function frameGate(userJustActed: () => boolean, now: () => number = Date.now): FrameGate {
  let lastOwnInput = -Infinity;
  let lastSave = -Infinity;
  return {
    ownInput: () => {
      lastOwnInput = now();
    },
    mayRun: (action) => {
      if (VIEW_ONLY.has(action)) return true;
      if (!userJustActed() || now() - lastOwnInput < ACTIVITY_LASTS || now() - lastSave < BETWEEN_SAVES) return false;
      lastSave = now();
      return true;
    },
  };
}

/** A key really pressed in a screen also counts as activity here, in its parent. */
export const userJustActed = (): boolean => navigator.userActivation?.isActive === true;

/** The one every screen's shortcuts go through. */
export const screenGate = frameGate(userJustActed);

/** Events in a screen don't reach this window, so whatever does is the shell's own. */
export function watchOwnInput(gate: FrameGate, target: Window = window): () => void {
  const heard = (e: Event) => {
    if (e.isTrusted) gate.ownInput();
  };
  target.addEventListener('pointerdown', heard, true);
  target.addEventListener('keydown', heard, true);
  return () => {
    target.removeEventListener('pointerdown', heard, true);
    target.removeEventListener('keydown', heard, true);
  };
}
