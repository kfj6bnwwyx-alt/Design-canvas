// What each of the viewer's keys does, given the things the viewer can do. Kept apart from Viewer.tsx so the table of
// keys can be tested without drawing a board.

import type { ViewerKey } from './keys.ts';
import type { ViewerTool } from './viewerState.ts';

/** What the viewer can do, which its keys are bound to. */
export interface ViewerDoings {
  zoom: (step: 'zoom-in' | 'zoom-out' | 'zoom-100') => void;
  fitAll: () => void;
  /** Escape: the innermost thing open lets go. */
  leave: () => void;
  chooseTool: (tool: ViewerTool) => void;
  walk: (to: 'select-parent' | 'select-child') => void;
  /** ⇧C: copy the picked element's name, if one is picked. */
  copyName: () => void;
  /** P: start stepping through the screens. */
  stepThrough: () => void;
}

/** The action for each key. */
export function viewerKeyActions(d: ViewerDoings): Record<ViewerKey, () => void> {
  return {
    'zoom-in': () => d.zoom('zoom-in'),
    'zoom-out': () => d.zoom('zoom-out'),
    'zoom-100': () => d.zoom('zoom-100'),
    'zoom-fit': d.fitAll,
    leave: d.leave,
    look: () => d.chooseTool('look'),
    inspect: () => d.chooseTool('inspect'),
    comment: () => d.chooseTool('comment'),
    'select-parent': () => d.walk('select-parent'),
    'select-child': () => d.walk('select-child'),
    'copy-name': d.copyName,
    'step-through': d.stepThrough,
  };
}
