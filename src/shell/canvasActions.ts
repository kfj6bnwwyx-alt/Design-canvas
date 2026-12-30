import type { Action } from '../shared/input.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { Board } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { Size } from './camera.ts';
import { type MenuAt, selectionMenuAt } from './contextMenu.ts';
import { FULL_BOARD } from './duplicates.ts';
import { fitBoard } from './fitBoard.ts';
import { fitWithHeadings } from './fitWithHeadings.ts';
import { itemDrag } from './itemDrag.ts';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import { screenDraw } from './screenDraw.ts';
import { selectionBox } from './selection.ts';
import type { BoardApi } from './useBoard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import type { CameraApi } from './useCamera.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import type { SelectionApi } from './useSelection.ts';
import { stepZoom } from './viewport.ts';

export interface ActionContext {
  boards: Pick<BoardApi, 'board' | 'tidy'>;
  actions: Pick<
    BoardActionsApi,
    | 'addDoc'
    | 'addDraft'
    | 'addFrame'
    | 'addNote'
    | 'addHeading'
    | 'copySelected'
    | 'deleteSelected'
    | 'duplicateSelected'
    | 'pasteAtPointer'
  >;
  camera: Pick<CameraApi, 'animateTo' | 'fitting' | 'zoomTo' | 'getView'>;
  commentFlow: Pick<CommentFlowApi, 'dismiss'>;
  selection: Pick<SelectionApi, 'clearSelection' | 'elementSel' | 'selection'>;
  inspectors: Inspectors;
  drawn: Board | null;
  sizes: Record<string, Size>;
  help: boolean;
  setHelp: (update: (open: boolean) => boolean) => void;
  tool: Tool;
  setTool: (tool: Tool) => void;
  /** Something that couldn't be done, said to the person. */
  say: (message: string) => void;
  show: (layer: keyof Layers) => void;
  /** Turn the right panel to the threads, as the Comment tool does: pressing the tool already chosen changes no state. */
  showThreads: () => void;
  toggleUi: () => void;
  toggleOutline: () => void;
  /** One screen at a time is shown (StepThrough.tsx): the board's keys and buttons do nothing. */
  stepping: boolean;
  stepThrough: () => void;
  copyName: () => void;
  undo: () => void;
  redo: () => void;
  /** Open a document's card over the board, to read. */
  openDoc: (id: string) => void;
  /** The board's element on the page, where a menu opened from the keyboard goes. */
  stage: HTMLElement | null;
  openMenu: (at: MenuAt) => void;
  /** Close the right-click menu, if one is open. */
  closeMenu: () => void;
}

/** The menu key or ⇧F10: the right-click menu for what's selected, or the board's. */
function openSelectionMenu({ boards, stage, selection, sizes, camera, openMenu }: ActionContext) {
  const r = stage?.getBoundingClientRect();
  if (boards.board && r) openMenu(selectionMenuAt(selection.selection, boards.board, sizes, camera.getView(), r));
}

/** Enter: into an element's first child, or open a document's card. */
function selectChild({ selection, inspectors, openDoc }: ActionContext) {
  const { selection: selected, elementSel } = selection;
  if (selected?.kind === 'doc') return openDoc(selected.id);
  if (elementSel) inspectors.send(elementSel.frameId, { type: 'select-child' });
}

/** The Draw tool, unless the board has no room for another screen. */
function takeDrawTool({ boards, setTool, say }: ActionContext) {
  if ((boards.board?.frames.length ?? 0) >= MAX_SCREENS) return say(FULL_BOARD);
  setTool('draw');
}

/** Esc, with nothing being dragged or drawn: the help, then a tool that only draws, then what's selected. */
function deselect({ help, setHelp, tool, setTool, commentFlow, selection }: ActionContext) {
  if (help) return setHelp(() => false);
  if (tool === 'draw') return setTool('inspect');
  if (!commentFlow.dismiss()) selection.clearSelection();
}

/**
 * Undo, redo and Esc while something's dragged put it back where it started, and drop a screen being drawn, and do
 * nothing else.
 */
const CANCELS_DRAG: ReadonlySet<Action> = new Set(['undo', 'redo', 'deselect']);

/** What each toolbar button and keyboard shortcut does. */
export function runCanvasAction(action: Action, ctx: ActionContext) {
  // A screen can forward a shortcut without the step-through dialog hearing it.
  if (ctx.stepping) return;
  if (CANCELS_DRAG.has(action) && (itemDrag.cancel() || screenDraw.cancel())) return;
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
      ctx.showThreads();
      return ctx.setTool('comment');
    case 'tool-connect':
      ctx.show('connectors');
      return ctx.setTool('connect');
    case 'tool-draw':
      return takeDrawTool(ctx);
    case 'zoom-in':
      return camera.zoomTo((z) => stepZoom(z, 1));
    case 'zoom-out':
      return camera.zoomTo((z) => stepZoom(z, -1));
    case 'zoom-100':
      return camera.zoomTo(() => 1);
    case 'zoom-fit': {
      const v = drawn && fitBoard(drawn, sizes, (b) => camera.fitting(b, 1));
      if (v) camera.animateTo(v);
      return;
    }
    case 'zoom-selection': {
      const board = ctx.boards.board;
      const v =
        board &&
        fitWithHeadings(
          (z) => selectionBox(selection.selection, board, sizes, z),
          (b) => camera.fitting(b, 4, 64),
        );
      if (v) camera.animateTo(v);
      return;
    }
    case 'deselect':
      return deselect(ctx);
    case 'select-parent':
      if (elementSel) inspectors.send(elementSel.frameId, { type: 'select-parent' });
      return;
    case 'select-child':
      return selectChild(ctx);
    case 'toggle-ui':
      return ctx.toggleUi();
    case 'toggle-outline':
      return ctx.toggleOutline();
    case 'step-through':
      return ctx.stepThrough();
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
    case 'add-heading':
      return actions.addHeading();
    case 'add-doc':
      return actions.addDoc();
    case 'delete':
      return actions.deleteSelected();
    case 'duplicate':
      return actions.duplicateSelected();
    case 'copy':
      return actions.copySelected();
    case 'paste':
      return actions.pasteAtPointer();
    case 'context-menu':
      return openSelectionMenu(ctx);
    case 'tidy-up':
      return ctx.boards.tidy();
    case 'help':
      return ctx.setHelp((open) => !open);
    case 'copy-name':
      return ctx.copyName();
  }
}
