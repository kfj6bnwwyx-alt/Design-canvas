// What someone has chosen on a published board: the tool in hand, the thread picked out, the element being inspected
// and the comment being started.

import type { ElementSnapshot } from '../shared/protocol.ts';
import type { CommentDraft } from './commentDraft.ts';

export type ViewerTool = 'look' | 'inspect' | 'comment';

/**
 * An element picked to inspect. Whoever has the element draws its box: a screen's inspector draws its own, and a saved
 * picture's file of elements will be drawn by the board. The panel reads the snapshot either way.
 */
export interface SelectedElement {
  screen: string;
  element: ElementSnapshot;
  from: 'inspector' | 'picture';
}

export interface ViewerState {
  tool: ViewerTool;
  /** The thread picked out in the list and on the board. */
  thread: string | null;
  element: SelectedElement | null;
  /** A comment started with the Comment tool, waiting to be taken to GitHub. */
  draft: CommentDraft | null;
  /** Screens whose pages still hold an element picked in them that is no longer the one picked: to be told to let go. */
  release: string[];
}

export type ViewerAction =
  | { type: 'tool'; tool: ViewerTool }
  | { type: 'select'; thread: string | null }
  | { type: 'element'; element: SelectedElement | null }
  /** A screen's page let go of what was picked in it, or went: whatever it had is no longer there to inspect. */
  | { type: 'element-gone'; screen: string }
  /** The element picked in a screen's page, measured again. */
  | { type: 'element-measured'; screen: string; element: ElementSnapshot }
  /** An element picked in a screen's page, which is now the only one picked: the screen that had the last lets go. */
  | { type: 'picked'; screen: string; element: ElementSnapshot }
  /** These screens were told to let go. */
  | { type: 'released'; screens: string[] }
  | { type: 'draft'; draft: CommentDraft | null };

export const initialViewerState: ViewerState = { tool: 'look', thread: null, element: null, draft: null, release: [] };

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'tool':
      // What was picked or started with one tool doesn't carry over to the next.
      return state.tool === action.tool ? state : { ...state, tool: action.tool, element: null, draft: null };
    case 'select':
      return state.thread === action.thread ? state : { ...state, thread: action.thread };
    case 'element':
      return state.element === action.element ? state : { ...state, element: action.element };
    // Decided here, on the state as it is now: messages from a page can arrive faster than the board renders.
    case 'element-gone':
      return state.element?.screen === action.screen ? { ...state, element: null } : state;
    case 'element-measured':
      return pickedIn(state, action.screen)
        ? { ...state, element: { screen: action.screen, element: action.element, from: 'inspector' } }
        : state;
    case 'picked':
      return picked(state, action.screen, action.element);
    case 'released':
      return state.release.some((s) => action.screens.includes(s))
        ? { ...state, release: state.release.filter((s) => !action.screens.includes(s)) }
        : state;
    case 'draft':
      return state.draft === action.draft ? state : { ...state, draft: action.draft };
  }
}

/**
 * A pick in a screen, decided on the state as it is now. Picks in two screens can arrive before the board has drawn
 * the first, so which screen had the last pick is never read from what was drawn: it's what this state held.
 */
function picked(state: ViewerState, screen: string, element: ElementSnapshot): ViewerState {
  const had = state.element;
  const letGo = had?.from === 'inspector' && had.screen !== screen ? had.screen : null;
  const waiting = state.release.filter((s) => s !== screen);
  const release = letGo && !waiting.includes(letGo) ? [...waiting, letGo] : waiting;
  return { ...state, element: { screen, element, from: 'inspector' }, release };
}

const pickedIn = (state: ViewerState, screen: string) =>
  state.element?.screen === screen && state.element.from === 'inspector';

/** What Escape puts away, nearest first: the comment being started, the element, the open screen, the picked thread. */
export function escapeStep(
  state: Pick<ViewerState, 'draft' | 'element' | 'thread'>,
  openScreen: string | null,
): 'draft' | 'element' | 'screen' | 'thread' | null {
  if (state.draft) return 'draft';
  if (state.element) return 'element';
  if (openScreen) return 'screen';
  return state.thread ? 'thread' : null;
}
