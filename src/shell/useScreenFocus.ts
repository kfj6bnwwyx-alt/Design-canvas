import { useEffect, useRef, useState } from 'react';
import type { InspectMode } from '../shared/protocol.ts';
import { boardWheel } from './boardWheel.ts';
import type { Inspectors } from './bridge.ts';
import { chosenByClick, focusedScreen, pressLetsGo, screenOfIframe, screenPresses } from './screenFocus.ts';
import { frameOfSelection, type Selection } from './selection.ts';

/** The screen clicked into: the shell's focus went into its iframe just after a real press there (screenFocus.ts). */
function useClickedInto(): string | null {
  const [clickedInto, setClickedInto] = useState<string | null>(null);
  useEffect(() => {
    // Either may come first: focus moving into the iframe, or the inspector's word of the press.
    const read = () => {
      const active = screenOfIframe(document.activeElement);
      const chosen = chosenByClick(active, screenPresses.last, performance.now());
      setClickedInto((was) => (chosen || active === was ? active : null));
    };
    // Focus going into a screen blurs the window; it's in the iframe once the blur is over.
    const onBlur = () => setTimeout(read);
    // A press on the board lets go of the page, though the board keeps focus where it was on a press; the page's
    // iframe is blurred, so the next click into it is heard again.
    const onPress = (e: PointerEvent) => {
      if (!pressLetsGo(e)) return;
      if (screenOfIframe(document.activeElement)) (document.activeElement as HTMLElement).blur();
      setClickedInto(null);
    };
    const stopHearing = screenPresses.subscribe(read);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', read);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      stopHearing();
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', read);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, []);
  return clickedInto;
}

/**
 * Tells each screen whether it's focused (screenFocus.ts), so a plain wheel scrolls in it only then, and keeps the
 * board's wheel (boardWheel.ts) telling the focused one when the board is being wheeled. Returns how to tell a
 * screen that has just loaded.
 */
export function useScreenFocus(inspectors: Inspectors, selection: Selection | null, mode: InspectMode) {
  const clickedInto = useClickedInto();
  const focused = focusedScreen(frameOfSelection(selection), mode, clickedInto);
  const told = useRef<string | null>(null);

  useEffect(() => {
    const before = told.current;
    if (before === focused) return;
    if (before) inspectors.send(before, { type: 'set-focus', focused: false });
    if (focused) inspectors.send(focused, { type: 'set-focus', focused: true });
    told.current = focused;
    boardWheel.focus(focused, (id) => inspectors.send(id, { type: 'board-wheel' }));
  }, [focused, inspectors]);

  return (frameId: string) => {
    if (frameId === focused) inspectors.send(frameId, { type: 'set-focus', focused: true });
  };
}
