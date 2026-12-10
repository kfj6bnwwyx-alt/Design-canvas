// A comment in hand (floating by its pin, or open in the panel) is let go by a press elsewhere on the board, as a
// selection is: on the empty board, on a screen's name, a note, or inside a screen.

import { useEffect } from 'react';
import { screenPresses } from './screenFocus.ts';
import { useLatest } from './useLatest.ts';

/** What belongs to a comment: a press there is the comment's own. */
const OF_A_COMMENT = '.comment-pin, .comment-card, .comment-composer';

/**
 * Whether a press lets go of the comment in hand: the main button, on the board, on nothing of a comment's, and not
 * the start of a pan (the hand tool or Space held), which only moves the view.
 */
export function pressLetsGo(e: { target: EventTarget | null; button: number }): boolean {
  const target = e.target;
  if (e.button !== 0 || !(target instanceof Element)) return false;
  const stage = target.closest('.stage');
  if (!stage || stage.classList.contains('can-pan')) return false;
  return !target.closest(OF_A_COMMENT);
}

/** Let go of the comment in hand (`letGo`) on a press elsewhere on the board or inside a screen, while `holding`. */
export function useCommentLetGo(holding: boolean, letGo: () => void): void {
  const latest = useLatest(letGo);
  useEffect(() => {
    if (!holding) return;
    const onDown = (e: PointerEvent) => {
      if (pressLetsGo(e)) latest.current();
    };
    // Heard before the board's things take the press for themselves; a press inside a screen happens in its page, and
    // comes by the inspector's word of it.
    window.addEventListener('pointerdown', onDown, true);
    const offScreens = screenPresses.subscribe(() => latest.current());
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      offScreens();
    };
  }, [holding, latest]);
}
