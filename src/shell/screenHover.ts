// The screen the pointer is resting on, as the shell keeps it (restingFacts.ts): a screen at rest wakes when the pointer
// stays on it. One for the page, like `screenUse`.

import { ScreenHover } from './restingFacts.ts';
import { restingScreens } from './restingScreens.ts';

/** The shell's own. */
export const screenHover = new ScreenHover(Date.now, (frameId) => restingScreens.wake(frameId));
