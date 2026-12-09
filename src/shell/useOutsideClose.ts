import { useEffect, useRef } from 'react';
import { screenPresses } from './screenFocus.ts';

/** A ref for a popup that closes on a press anywhere outside it. */
export function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) latest.current();
    };
    // Heard before the board's things take the press for themselves (a screen's name, a note), and a press inside a
    // screen, which happens in its page, by the inspector's word of it.
    window.addEventListener('pointerdown', onDown, true);
    const offScreens = screenPresses.subscribe(() => latest.current());
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      offScreens();
    };
  }, [open]);
  return ref;
}
