// The published board's wheel: the board's own (src/shell/boardWheel.ts), kept apart from the canvas's. A screen gets
// the wheel only once it's open (openScreen.ts), so the open one is the focused one; it's told when the board is being
// wheeled, so a pan that comes onto it carries on. What a screen says about the wheel counts only while the viewer last
// saw the pointer over it (watched from main.tsx).

import { createBoardWheel } from '../shell/boardWheel.ts';
import { pointerSpot } from '../shell/pointerSpot.ts';

export const viewerPointer = pointerSpot();

export const viewerWheel = createBoardWheel((el) => viewerPointer.over(el));
