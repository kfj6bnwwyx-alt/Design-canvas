import type { Action } from '../shared/input.ts';
import type { Board } from './board.ts';
import { boundsOf } from './boardLayout.ts';
import type { Inspectors } from './bridge.ts';
import type { Size } from './camera.ts';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import { selectionBox } from './selection.ts';
import type { useBoard } from './useBoard.ts';
import type { useBoardActions } from './useBoardActions.ts';
import type { useCamera } from './useCamera.ts';
import type { useCommentFlow } from './useCommentFlow.ts';
import type { useSelection } from './useSelection.ts';
import { stepZoom } from './viewport.ts';

export interface ActionContext {
  boards: Pick<ReturnType<typeof useBoard>, 'board' | 'tidy'>;
  actions: Pick<ReturnType<typeof useBoardActions>, 'addDraft' | 'addFrame' | 'addNote' | 'deleteSelected'>;
  camera: Pick<ReturnType<typeof useCamera>, 'animateTo' | 'fitting' | 'zoomTo'>;
  commentFlow: Pick<ReturnType<typeof useCommentFlow>, 'dismiss'>;
  selection: Pick<ReturnType<typeof useSelection>, 'clearSelection' | 'elementSel' | 'selection'>;
  inspectors: Inspectors;
  drawn: Board | null;
  sizes: Record<string, Size>;
  help: boolean;
  setHelp: (update: (open: boolean) => boolean) => void;
  setTool: (tool: Tool) => void;
  show: (layer: keyof Layers) => void;
  toggleUi: () => void;
  copyName: () => void;
  undo: () => void;
  redo: () => void;
}

/** What each toolbar button and keyboard shortcut does. */
export function runCanvasAction(action: Action, ctx: ActionContext) {
  const { actions, camera, selection, inspectors, drawn, sizes } = ctx;
  const { elementSel } = selection;
  switch (action) {
    case 'tool-inspect':
      return ctx.setTool('inspect');
    case 'tool-hand':
      return ctx.setTool('hand');
    case 'tool-interact':
      return ctx.setTool('interact');
    case 'tool-comment':
      ctx.show('comments');
      return ctx.setTool('comment');
    case 'tool-connect':
      ctx.show('connectors');
      return ctx.setTool('connect');
    case 'zoom-in':
      return camera.zoomTo((z) => stepZoom(z, 1));
    case 'zoom-out':
      return camera.zoomTo((z) => stepZoom(z, -1));
    case 'zoom-100':
      return camera.zoomTo(() => 1);
    case 'zoom-fit': {
      const v = drawn && camera.fitting(boundsOf(drawn, sizes), 1);
      if (v) camera.animateTo(v);
      return;
    }
    case 'zoom-selection': {
      const board = ctx.boards.board;
      const v = board && camera.fitting(selectionBox(selection.selection, board, sizes), 4, 64);
      if (v) camera.animateTo(v);
      return;
    }
    case 'deselect':
      if (ctx.help) return ctx.setHelp(() => false);
      if (!ctx.commentFlow.dismiss()) selection.clearSelection();
      return;
    case 'select-parent':
      if (elementSel) inspectors.send(elementSel.frameId, { type: 'select-parent' });
      return;
    case 'select-child':
      if (elementSel) inspectors.send(elementSel.frameId, { type: 'select-child' });
      return;
    case 'toggle-ui':
      return ctx.toggleUi();
    case 'undo':
      return ctx.undo();
    case 'redo':
      return ctx.redo();
    case 'add-frame':
      return actions.addFrame();
    case 'add-draft':
      return actions.addDraft();
    case 'add-note':
      return actions.addNote();
    case 'delete':
      return actions.deleteSelected();
    case 'tidy-up':
      return ctx.boards.tidy();
    case 'help':
      return ctx.setHelp((open) => !open);
    case 'copy-name':
      return ctx.copyName();
  }
}
