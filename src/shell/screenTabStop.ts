import { frameOfSelection, type Selection } from './selection.ts';

/**
 * The screen whose page Tab goes into: only the one the selection is in, the screen itself or an element in it. The screens come first on the board, and a
 * page can hold hundreds of links, so with every screen a stop the keyboard would never reach the toolbar or the panel.
 * A screen clicked into has the focus in its page already, and Tab moves through that page whatever this says.
 */
export const tabStopScreen = (selected: Selection | null): string | null => frameOfSelection(selected);

/** The `tabindex` of a screen's iframe: out of the Tab order keeps its whole page out, and it can still be clicked into. */
export const screenTabIndex = (stop: boolean): 0 | -1 => (stop ? 0 : -1);
