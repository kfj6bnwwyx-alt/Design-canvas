import { useEffect, useRef } from 'react';
import { closesPopup, focusAfterClose } from './popupKeys.ts';
import { screenPresses } from './screenFocus.ts';

/**
 * A ref for a popup and the button that opens it. Every toolbar popup closes the same way: on a press anywhere outside
 * it, and on Esc, which is then the popup's alone (the board keeps its selection). `stepBack` takes an Esc that only
 * closes something inside the popup, and says it did. `yields` says an Esc is some field's in the popup, which it is
 * then left to reach.
 */
export function useOutsideClose(open: boolean, close: () => void, stepBack?: () => boolean, yields?: () => boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(close);
  latest.current = close;
  const back = useRef(stepBack);
  back.current = stepBack;
  const left = useRef(yields);
  left.current = yields;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) latest.current();
    };
    // Heard before the board's things take the press for themselves (a screen's name, a note), and a press inside a
    // screen, which happens in its page, by the inspector's word of it.
    window.addEventListener('pointerdown', onDown, true);
    const onKey = (e: KeyboardEvent) => {
      if (!closesPopup(e) || left.current?.()) return;
      e.preventDefault();
      e.stopPropagation();
      // A popup with a second level goes back a level first, and stays open.
      if (back.current?.()) return;
      focusAfterClose(ref.current, document.activeElement)?.focus();
      latest.current();
    };
    window.addEventListener('keydown', onKey, true);
    const offScreens = screenPresses.subscribe(() => latest.current());
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      offScreens();
    };
  }, [open]);
  return ref;
}
