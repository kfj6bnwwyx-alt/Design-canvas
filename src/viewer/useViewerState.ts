import { useCallback, useMemo, useReducer } from 'react';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { CommentDraft } from './commentDraft.ts';
import { initialViewerState, type SelectedElement, type ViewerTool, viewerReducer } from './viewerState.ts';

/** The tool, the picked thread, the inspected element and the comment being started, for the bar, board and panels. */
export function useViewerState() {
  const [state, dispatch] = useReducer(viewerReducer, initialViewerState);
  const setTool = useCallback((tool: ViewerTool) => dispatch({ type: 'tool', tool }), []);
  const selectThread = useCallback((thread: string | null) => dispatch({ type: 'select', thread }), []);
  const setElement = useCallback((element: SelectedElement | null) => dispatch({ type: 'element', element }), []);
  const setDraft = useCallback((draft: CommentDraft | null) => dispatch({ type: 'draft', draft }), []);
  const pick = useCallback(
    (screen: string, element: ElementSnapshot) => dispatch({ type: 'picked', screen, element }),
    [],
  );
  const released = useCallback((screens: string[]) => dispatch({ type: 'released', screens }), []);
  const elementGone = useCallback((screen: string) => dispatch({ type: 'element-gone', screen }), []);
  const elementMeasured = useCallback(
    (screen: string, element: ElementSnapshot) => dispatch({ type: 'element-measured', screen, element }),
    [],
  );
  return useMemo(
    () => ({ ...state, setTool, selectThread, setElement, setDraft, elementGone, elementMeasured, pick, released }),
    [state, setTool, selectThread, setElement, setDraft, elementGone, elementMeasured, pick, released],
  );
}

export type ViewerStateApi = ReturnType<typeof useViewerState>;
