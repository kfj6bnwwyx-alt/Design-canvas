// Which screen someone is working in: the one chosen in Interact mode (clicked into, or selected), or the one the
// pointer is on there. A question put to a page (screenWatch.ts) changes its window, which a page may answer by closing
// what is open in it, so a page in use is let be.

import type { InspectMode } from '../shared/protocol.ts';
import { screenPointer } from './framePointer.ts';
import { iframeOfScreen } from './screenFocus.ts';

export interface ScreenUse {
  /** The screen focused, and whether the board is in Interact mode, as the board tells it. */
  set: (focused: string | null, mode: InspectMode) => void;
  /** Whether someone is working in this screen. */
  isIn: (frameId: string) => boolean;
}

/** `pointerOn` says whether the pointer is on a screen's iframe. */
export function screenUseStore(
  pointerOn: (frameId: string) => boolean,
  iframeOf: (frameId: string) => Element | null = iframeOfScreen,
): ScreenUse {
  let focused: string | null = null;
  let interact = false;
  return {
    set: (next, mode) => {
      focused = next;
      interact = mode === 'interact';
    },
    isIn: (frameId) => interact && (focused === frameId || (!!iframeOf(frameId) && pointerOn(frameId))),
  };
}

/** The shell's own. */
export const screenUse = screenUseStore((frameId) => screenPointer.isOver(iframeOfScreen(frameId)));
