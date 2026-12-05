import { useEffect } from 'react';
import { type Action, isTyping, keyBelongsToTarget, matchShortcut, runsOnRepeat } from '../shared/input.ts';
import { useLatest } from './useLatest.ts';

/** The board's action for a key pressed in the shell, taken from the browser; null to leave the key alone. */
function boardAction(e: KeyboardEvent): Action | null {
  if (keyBelongsToTarget(e.target, e)) return null;
  const action = matchShortcut(e);
  if (!action) return null;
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
      if (e.code === 'Space' && !isTyping(e.target)) {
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
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [latest, setSpaceHeld]);
}
