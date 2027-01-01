import { type FrameModel, sizeOf } from '../model/board.ts';
import type { Box } from '../model/viewport.ts';
import type { NamedThing } from '../shared/names.ts';
import type { ActionContext } from './canvasActions.ts';
import { copyNameAsked } from './copyAsk.ts';
import type { OutlineDomain, ViewDomain } from './domains.ts';
import type { MessageContext } from './inspectorMessages.ts';
import { type Layers, visibleBoard } from './layers.ts';
import { pressListKey } from './panelFocus.ts';
import { appLayout } from './panels.ts';
import type { Pointing } from './pointing.ts';
import { frameOfSelection, stillDrawn } from './selection.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import type { BoardAreas } from './useBoardShell.ts';
import type { ClaudeRunsApi } from './useClaude.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import { useDocPlacing } from './useDocPlacing.ts';
import type { DocsApi } from './useDocs.ts';
import { useFitOnLoad } from './useFitOnLoad.ts';
import { useLayersTab } from './useLayersTab.ts';
import { usePanelShift } from './usePanelShift.ts';
import type { PanelsApi } from './usePanels.ts';
import { useStepThrough } from './useStepThrough.ts';
import type { Trouble } from './useTrouble.ts';
import type { UiApi } from './useUiState.ts';
import type { WorkingApi } from './useWorking.ts';

interface Options extends Pick<BoardAreas, 'base' | 'chosen' | 'undo'> {
  ui: UiApi;
  docs: DocsApi;
  names: NamedThing[];
  talk: {
    commentFlow: Pick<CommentFlowApi, 'closeFloating' | 'cancelDraft' | 'pinRects'>;
    working: Pick<WorkingApi, 'marks'>;
  };
  asking: { panels: PanelsApi; claude: { runs: Pick<ClaudeRunsApi, 'approvals'> } };
  pointing: Pointing;
  menuActions: BoardActionsApi;
  target: string | null;
  /** Whether the interface is hidden as it is now, not as it was when a menu was made. */
  uiHiddenNow: { readonly current: boolean };
  theme: ViewDomain['theme'];
  trouble: Trouble;
}

/**
 * How the board is looked at: fitting it, stepping through its screens, keeping it still as panels come and go, the
 * Layers tab, and cards for documents that have none. Last of the areas, since it puts away what the others opened.
 */
export function useBoardViewShell(options: Options) {
  const { base, chosen, undo, ui, docs, names, trouble } = options;
  const { commentFlow, working } = options.talk;
  const { panels, claude } = options.asking;
  const { boards, layers, show, drawn, viewport, camera, inspectors } = base;
  const { board, sizes } = boards;
  const { selection, menu, outline, status } = chosen;
  const { history } = undo;
  const { refit } = useFitOnLoad(drawn, sizes, camera, ui.uiHidden);
  const placing = useDocPlacing({
    boards,
    docs,
    camera,
    selectItem: selection.selectItem,
    show,
    checkpoint: history.checkpoint,
    claudeCheckpoint: history.claudeCheckpoint,
  });

  const step = useStepThrough({
    entries: outline.entries,
    board,
    sizes,
    stage: viewport,
    camera,
    onStep: (id) => id && selection.selectItem({ kind: 'frame', id }),
  });
  // What's open over the board is put away first: the screen is shown on its own. A document stays, and nothing is
  // stepped through under it.
  const startStepping = () => {
    if (ui.openDoc) return;
    commentFlow.closeFloating();
    commentFlow.cancelDraft();
    ui.setEditingNote(null);
    menu.closeMenu();
    ui.setHelp(() => false);
    step.start(frameOfSelection(selection.selection));
  };
  // Stepping hides the interface as ⌘\ does, leaving what the person had as it was.
  const hidden = ui.uiHidden || step.open;

  const boxOf = (f: FrameModel): Box => ({ x: f.x, y: f.y, ...sizeOf(f, sizes) });
  usePanelShift({
    claude: appLayout(panels.shown, hidden, claude.runs.approvals.length > 0).claude,
    hidden,
    stepping: step.open,
    settled: panels.settled,
    stage: viewport,
    drawn: !!drawn,
    camera,
    refit,
    screens: () => (drawn?.frames ?? []).map(boxOf),
    chosen: () => {
      const id = frameOfSelection(selection.selection);
      const frame = drawn?.frames.find((f) => f.id === id);
      return frame ? boxOf(frame) : null;
    },
  });

  // Something hidden lets go of the selection and any open comment.
  const toggleLayer = (layer: keyof Layers) => {
    const next = base.toggle(layer);
    if (next[layer]) return;
    if (layer === 'comments') commentFlow.closeFloating();
    if (board && !stillDrawn(selection.selection, visibleBoard(board, next), sizes)) selection.setSelection(null);
  };

  const layersTab = useLayersTab({
    board,
    sizes,
    titles: status.titles,
    selection: selection.selection,
    kept: chosen.kept,
    selectItem: selection.selectItem,
    panels,
    hidden,
    inspectors,
    camera,
    stage: () => viewport.current?.getBoundingClientRect() ?? null,
  });
  const copyName = () =>
    copyNameAsked({
      selection: selection.selection,
      names,
      frames: chosen.screens.frames,
      // The menu shows the interface and then runs what it was made with, so this is read as it is now.
      hidden: options.uiHiddenNow.current,
      ask: () => {
        panels.showRight('controls');
        ui.signalCopy();
      },
      failed: trouble.say,
    });
  const listed: OutlineDomain = { ...outline, ...placing, tree: layersTab.tree };
  return {
    step,
    outline: listed,
    view: {
      frame: { viewport, toolbar: base.toolbar, camera },
      ui: { ...ui, uiHidden: hidden },
      history,
      menu,
      panels,
      theme: options.theme,
      layers,
      show,
      toggleLayer,
    },
    /** All of the board's domain but what a screen's messages give it. */
    board: {
      renameDoc: undo.renameDoc,
      newScreen: undo.newScreen,
      trouble,
      boards,
      actions: options.menuActions,
      inspectors,
      ui,
      docs,
      target: options.target,
      connected: status.connected,
      pageLeaving: status.pageLeaving,
      pointing: options.pointing,
      lineRects: commentFlow.pinRects,
      working: working.marks,
      names,
      activity: base.activity.events,
      activityView: base.activityView,
      activityFailed: base.activity.failed,
    },
    hears: {
      onTreeRead: layersTab.onTreeRead,
      onTreeChanged: layersTab.onTreeChanged,
      onPageReady: layersTab.onPageReady,
      onElementSelected: layersTab.onSelected,
    } satisfies Partial<MessageContext>,
    does: {
      toggleOutline: () => pressListKey(panels, hidden),
      stepping: step.open,
      stepThrough: startStepping,
      copyName,
    } satisfies Partial<ActionContext>,
  };
}
