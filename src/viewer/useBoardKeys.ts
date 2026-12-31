import { type RefObject, useLayoutEffect } from 'react';
import { keyBelongsToTarget } from '../shared/input.ts';
import { type ViewerKey, viewerKey } from './keys.ts';

/**
 * The board's own keys, pressed anywhere but in a field, each run through `run`, which says false for a key it leaves
 * to another listener.
 */
export function useBoardKeys(run: RefObject<(key: ViewerKey) => boolean>): void {
  // A layout effect, so that the listener is there as soon as the board is: a plain effect runs a moment after it can
  // be seen, and a key pressed in between is lost.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || keyBelongsToTarget(e.target, e)) return;
      const key = viewerKey(e);
      if (!key) return;
      // A held P starts stepping once, as it does on the canvas.
      if (e.repeat && key === 'step-through') return e.preventDefault();
      if (run.current(key)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);
}
