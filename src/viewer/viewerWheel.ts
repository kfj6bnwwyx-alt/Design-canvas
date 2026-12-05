// The published board's wheel: the board's own (src/shell/boardWheel.ts), kept apart from the canvas's. A screen scrolls
// with the wheel only once it's chosen, open in Look or holding the element picked (viewerFocus.ts); it's told when
// the board is being wheeled, so a pan that comes onto it carries on. What a screen says about the wheel counts only while the viewer last
// saw the pointer over it (watched from main.tsx).

import { createBoardWheel } from '../shell/boardWheel.ts';
import { pointerSpot } from '../shell/pointerSpot.ts';

/**
 * How far outside a screen the viewer's last pointer event may be for the pointer to count as gone into it: a draft is
 * sandboxed, so it runs in a process of its own, and the viewer hears nothing at its edge (pointerSpot.ts).
 */
const REACH = 32;

export const viewerPointer = pointerSpot(undefined, REACH);

export const viewerWheel = createBoardWheel((el) => viewerPointer.over(el));
