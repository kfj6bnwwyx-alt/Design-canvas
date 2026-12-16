import { useEffect } from 'react';
import {
  type Action,
  enterAfterClick,
  isTyping,
  keyBelongsToTarget,
  matchShortcut,
  runsOnRepeat,
} from '../shared/input.ts';
import { clickedButton, watchClickedButton } from './clickedButton.ts';
import { useLatest } from './useLatest.ts';

/**
 * Whether a key was pressed outside a dialog that is open over the board (a document): the board's keys do nothing
 * behind it, wherever the focus got to.
 */
export function behindDialog(target: EventTarget | null): boolean {
  const dialog = document.querySelector('[aria-modal="true"]');
  return !!dialog && !(target instanceof Node && dialog.contains(target));
}

/** The board's action for a key pressed in the shell, taken from the browser; null to leave the key alone. */
function boardAction(e: KeyboardEvent): Action | null {
  if (behindDialog(e.target)) return null;
  if (keyBelongsToTarget(e.target, e) && !enterAfterClick(e.target, e, clickedButton.is(e.target))) return null;
  const action = matchShortcut(e);
  if (!action) return null;
  // Copying and pasting go through the browser's own events, which the system clipboard needs (clipboardEvents.ts).
  if (action === 'copy' || action === 'paste') return null;
  e.preventDefault(); // e.g. not the browser's own ⌘+ page zoom
  return e.repeat && !runsOnRepeat(action) ? null : action;
}

/**
 * Canvas shortcuts while focus is in the shell (the pages forward their own).
 * Space is reported separately: it pans while held.
 */
export function useShortcuts(run: (action: Action) => void, setSpaceHeld: (down: boolean) => void) {
  const latest = useLatest(run);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // In the shell Space pans even with a toolbar button focused, as in Figma.
      if (e.code === 'Space' && !isTyping(e.target) && !behindDialog(e.target)) {
        e.preventDefault();
        if (!e.repeat) setSpaceHeld(true);
        return;
      }
      const action = boardAction(e);
      if (action) latest.current(action);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    // A key released while the window was in the background never sends keyup.
    const onBlur = () => setSpaceHeld(false);
    const onVisibility = () => {
      if (document.hidden) setSpaceHeld(false);
    };
    const unwatch = watchClickedButton(window);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unwatch();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [latest, setSpaceHeld]);
}
