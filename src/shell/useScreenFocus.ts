import { useCallback, useEffect, useRef, useState } from 'react';
import type { InspectMode } from '../shared/protocol.ts';
import { boardWheel } from './boardWheel.ts';
import type { Inspectors } from './bridge.ts';
import { letGoOfFieldOnScreenPress } from './fieldFocus.ts';
import {
  chosenByClick,
  commentChoice,
  focusedScreen,
  iframeOfScreen,
  pressLetsGo,
  screenComments,
  screenOfIframe,
  screenPresses,
  screenToFocus,
  stillClickedInto,
} from './screenFocus.ts';
import { screenUse } from './screenUse.ts';
import { frameOfSelection, type Selection } from './selection.ts';
import { useLatest } from './useLatest.ts';

/**
 * The screen clicked into: the shell's focus went into its iframe just after a real press there (screenFocus.ts). In
 * Interact, a press that focus didn't follow puts it there itself.
 */
function useClickedInto(mode: InspectMode): [string | null, () => void] {
  const [clickedInto, setClickedInto] = useState<string | null>(null);
  const modeNow = useLatest(mode);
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
    const pressed = () => {
      const pressedIn = screenPresses.last && iframeOfScreen(screenPresses.last.frameId);
      letGoOfFieldOnScreenPress(pressedIn, document.activeElement);
      const into = screenToFocus(screenPresses.last, screenOfIframe(document.activeElement), modeNow.current);
      if (into) iframeOfScreen(into)?.focus();
      read();
    };
    const stopHearing = screenPresses.subscribe(pressed);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', read);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      stopHearing();
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', read);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [modeNow]);
  const forget = useCallback(() => setClickedInto(null), []);
  return [clickedInto, forget];
}

/**
 * The screen a comment was last dropped or pinned in, while Comment is the tool: that click picks nothing, so it is the
 * click that chooses the screen. Let go by a press on the board, Esc, another tool, or the screen leaving the board.
 */
function useCommentedIn(mode: InspectMode, onBoard: readonly { id: string }[]): string | null {
  const [commentedIn, setCommentedIn] = useState<string | null>(null);
  const modeNow = useLatest(mode);
  useEffect(
    () => screenComments.subscribe(() => setCommentedIn(commentChoice(screenComments.last, modeNow.current))),
    [modeNow],
  );
  useEffect(() => {
    // A press in the comment's own card or on a pin is the comment's: it keeps the screen.
    const ownPress = (e: Event) => e.target instanceof Element && !!e.target.closest('.comment-layer');
    const letGo = (e: Event) => {
      if (e instanceof PointerEvent ? pressLetsGo(e) && !ownPress(e) : (e as KeyboardEvent).key === 'Escape')
        setCommentedIn(null);
    };
    document.addEventListener('pointerdown', letGo, true);
    document.addEventListener('keydown', letGo, true);
    return () => {
      document.removeEventListener('pointerdown', letGo, true);
      document.removeEventListener('keydown', letGo, true);
    };
  }, []);
  useEffect(() => {
    if (mode !== 'comment') setCommentedIn(null);
  }, [mode]);
  const still = stillClickedInto(commentedIn, onBoard);
  // A screen taken off the board isn't chosen again when undo brings it back.
  useEffect(() => {
    if (commentedIn && !still) setCommentedIn(null);
  }, [commentedIn, still]);
  return still;
}

/**
 * Tells each screen whether it's focused (screenFocus.ts), so a plain wheel scrolls in it only then, and keeps the
 * board's wheel (boardWheel.ts) telling the focused one when the board is being wheeled. Returns how to tell a
 * screen that has just loaded.
 */
export function useScreenFocus(
  inspectors: Inspectors,
  selection: Selection | null,
  mode: InspectMode,
  onBoard: readonly { id: string }[],
) {
  const [pressedInto, forget] = useClickedInto(mode);
  // A screen taken off the board is no longer clicked into, though nothing tells the page's focus went with it.
  const clickedInto = stillClickedInto(pressedInto, onBoard);
  useEffect(() => {
    if (pressedInto && !clickedInto) forget();
  }, [pressedInto, clickedInto, forget]);
  const commentedIn = useCommentedIn(mode, onBoard);
  const focused = focusedScreen(frameOfSelection(selection), mode, clickedInto, commentedIn);
  const told = useRef<string | null>(null);
  screenUse.set(focused, mode);

  useEffect(() => {
    const before = told.current;
    if (before === focused) return;
    if (before) inspectors.send(before, { type: 'set-focus', focused: false });
    if (focused) inspectors.send(focused, { type: 'set-focus', focused: true });
    told.current = focused;
    boardWheel.focus(focused, (id) => inspectors.send(id, { type: 'board-wheel' }));
  }, [focused, inspectors]);
  useEffect(() => {
    boardWheel.scrollingWith((id, wheel) => inspectors.send(id, { type: 'scroll-on', wheel }));
  }, [inspectors]);

  return (frameId: string) => {
    if (frameId === focused) inspectors.send(frameId, { type: 'set-focus', focused: true });
  };
}
