import { type RefObject, useEffect } from 'react';
import { keyBelongsToTarget } from '../shared/input.ts';
import { type ViewerKey, viewerKey } from './keys.ts';

/** The board's own keys, pressed anywhere but in a field, each run through `run`. */
export function useBoardKeys(run: RefObject<(key: ViewerKey) => void>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || keyBelongsToTarget(e.target, e)) return;
      const key = viewerKey(e);
      if (!key) return;
      e.preventDefault();
      run.current(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);
}
