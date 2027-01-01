import { useEffect, useMemo } from 'react';
import type { Board, FrameModel } from '../model/board.ts';
import { isInSource, isVerified } from '../model/editSending.ts';
import type { Size } from '../model/viewport.ts';
import { useAgentSayings, useAgentStatus } from './AgentPresence.tsx';
import { type Inspectors, useInspectors } from './bridge.ts';
import type { ActionContext } from './canvasActions.ts';
import { useDocRenaming, useTypingLetGo } from './docRenaming.ts';
import { frameHearing } from './frameHearing.ts';
import type { MessageContext } from './inspectorMessages.ts';
import { visibleBoard } from './layers.ts';
import { tellScreen } from './screenLife.ts';
import { useActivity } from './useActivity.ts';
import { useActivityView } from './useActivityView.ts';
import type { AskClaudeApi } from './useAskClaude.ts';
import { useBoard } from './useBoard.ts';
import { useBoardActions } from './useBoardActions.ts';
import { useBoardCamera } from './useBoardCamera.ts';
import { useBoardHistory } from './useBoardHistory.ts';
import type { ShellConfig } from './useCanvasConfig.ts';
import { useClipboardEvents } from './useClipboardEvents.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import { useContextMenu } from './useContextMenu.ts';
import type { DocsApi } from './useDocs.ts';
import type { EditingApi } from './useEditing.ts';
import { useFrameStatus } from './useFrameStatus.ts';
import { useKeptScreen } from './useKeptScreen.ts';
import { useLayers } from './useLayers.ts';
import { useLeftPages } from './useLeftPages.ts';
import { useMenuClipboard } from './useMenuClipboard.ts';
import { useNewScreen } from './useNewScreen.ts';
import { useOutline } from './useOutline.ts';
import { useResting } from './useResting.ts';
import { useSelection } from './useSelection.ts';
import { behindDialog } from './useShortcuts.ts';
import type { Trouble } from './useTrouble.ts';
import type { UiApi } from './useUiState.ts';
import type { WorkingApi } from './useWorking.ts';

const NO_FRAMES: FrameModel[] = [];

/** The screens on the board and how each is reached: the little every area needs of this one. */
export interface Screens {
  board: Board | null;
  frames: FrameModel[];
  sizes: Record<string, Size>;
  inspectors: Inspectors;
  /** Which screens' inspectors answer. */
  connected: Record<string, boolean>;
}

/**
 * The board, its camera, what of it is drawn, and the line to its screens' pages. What agents say they're doing and the
 * activity log start here too: both are shown over the board, and are heard before the threads and documents.
 */
export function useBoardShell(
  { target, projectKey, origins }: Pick<ShellConfig, 'target' | 'projectKey' | 'origins'>,
  uiHidden: boolean,
  onMessage: Parameters<typeof useInspectors>[1],
) {
  const boards = useBoard(target, projectKey);
  const agents = { status: useAgentStatus(), sayings: useAgentSayings() };
  const { board, sizes } = boards;
  const { layers, show, toggle } = useLayers(target);
  // What's drawn: the board less anything hidden from view.
  const drawn = useMemo(() => board && visibleBoard(board, layers), [board, layers]);
  const { viewport, toolbar, camera } = useBoardCamera(uiHidden);
  const inspectors = useInspectors(origins, onMessage);
  const activity = useActivity();
  const activityView = useActivityView(projectKey, activity.events);
  const stage = viewport.current;
  return {
    boards,
    layers,
    show,
    toggle,
    drawn,
    viewport,
    toolbar,
    camera,
    inspectors,
    agents,
    activity,
    activityView,
    hears: { boards, camera, inspectors, origins, stage } satisfies Partial<MessageContext>,
    does: { boards, camera, inspectors, drawn, sizes, show, stage } satisfies Partial<ActionContext>,
  };
}

type BoardShell = ReturnType<typeof useBoardShell>;

/** What's selected on the board, the screens' pages coming and going, the right-click menu and the outline. */
export function useBoardSelection(base: BoardShell, docs: Pick<DocsApi, 'bySlug'>) {
  const { boards, camera, inspectors, show } = base;
  const { board, sizes } = boards;
  const status = useFrameStatus();
  useEffect(() => frameHearing.onSilent(status.pageLeaving), [status.pageLeaving]);
  useLeftPages(status.connected, boards.pageLoaded);
  const { selection, kept } = useKeptScreen(useSelection(board, inspectors), board?.frames);
  const menu = useContextMenu(selection.selectItem, selection.canvasSel, camera.stop);
  const outline = useOutline({
    board,
    docs: docs.bySlug,
    sizes,
    camera,
    selection: selection.selection,
    selectItem: selection.selectItem,
    show,
  });
  const screens: Screens = {
    board,
    frames: board?.frames ?? NO_FRAMES,
    sizes,
    inspectors,
    connected: status.connected,
  };
  return {
    status,
    selection,
    kept,
    menu,
    outline,
    screens,
    hears: { selection, status, openMenu: menu.openMenu } satisfies Partial<MessageContext>,
    does: { selection, openMenu: menu.openMenu, closeMenu: menu.closeMenu } satisfies Partial<ActionContext>,
  };
}

type BoardSelection = ReturnType<typeof useBoardSelection>;

interface ActingOptions {
  /** What `useBoardShell` and `useBoardSelection` gave. */
  base: BoardShell;
  chosen: BoardSelection;
  config: Pick<ShellConfig, 'origins' | 'projectKey'>;
  editing: Pick<EditingApi, 'edits' | 'sending'>;
  docs: DocsApi;
  ui: Pick<UiApi, 'setTool' | 'setEditingNote' | 'setOpenDoc' | 'focusAsk'>;
  say: Trouble['say'];
}

/** What can be done to the board, with the keyboard's and the menu's Copy and Paste. */
export function useBoardActing({ base, chosen, config, editing, docs, ui, say }: ActingOptions) {
  const { boards, camera, inspectors, show } = base;
  const { selection, status } = chosen;
  const actions = useBoardActions({
    boards,
    camera,
    selection,
    edits: editing.edits,
    sending: editing.sending,
    inspectors,
    origins: config.origins,
    show,
    setTool: ui.setTool,
    setEditingNote: ui.setEditingNote,
    setOpenDoc: ui.setOpenDoc,
    docs,
    pageLeaving: status.pageLeaving,
    onDraftAdded: ui.focusAsk,
    onFailed: say,
  });
  useClipboardEvents({
    selected: () => selection.canvasSel,
    copy: actions.copySelected,
    paste: actions.pasteAtPointer,
    tell: say,
    project: () => config.projectKey ?? null,
    behindDialog,
  });
  const menuActions = useMenuClipboard(actions, say, config.projectKey ?? null);
  return { actions, menuActions, does: { actions } satisfies Partial<ActionContext> };
}

interface UndoOptions {
  /** What `useBoardShell`, `useBoardSelection` and `useBoardActing` gave. */
  base: BoardShell;
  chosen: BoardSelection;
  actions: ReturnType<typeof useBoardActing>['actions'];
  editing: Pick<EditingApi, 'edits' | 'pages' | 'sentEdits' | 'ledger' | 'takenBack' | 'tokenReads'>;
  docs: Pick<DocsApi, 'moved' | 'during' | 'renamed' | 'bySlug' | 'loaded'>;
  claude: Pick<AskClaudeApi, 'ask' | 'report' | 'runs'>;
  ui: Pick<UiApi, 'keepLive' | 'setTool' | 'setPointerOver'>;
  config: Pick<ShellConfig, 'noApp'>;
  /** Screens Claude is working in, and the one a comment is being written or read on: neither rests. */
  talk: {
    working: Pick<WorkingApi, 'marks' | 'pageLoaded'>;
    commentFlow: Pick<CommentFlowApi, 'draft' | 'floating' | 'pageLoaded'>;
  };
  /** Changes as what is counted in the screens does (useResting.ts). */
  counting: number;
  say: Trouble['say'];
}

/** Undo over the board, the edits and drafts' text, with what makes steps of its own in it, and which screens rest. */
export function useBoardUndo(options: UndoOptions) {
  const { base, chosen, actions, editing, docs, claude, ui, say } = options;
  const { boards, camera, viewport, inspectors, layers } = base;
  const { selection, status, screens } = chosen;
  const { commentFlow, working } = options.talk;
  const { edits, pages } = editing;
  const { sent } = editing.sentEdits;
  useResting({
    frames: screens.frames,
    sizes: screens.sizes,
    getView: camera.getView,
    viewport,
    selection: selection.selection,
    edits: edits.edits,
    pages,
    verified: (t) => isVerified(t, sent),
    sent,
    snapshotAgain: (frameId) => inspectors.send(frameId, { type: 'snapshot-again' }),
    working: working.marks,
    layered: boards.layered,
    commentOn: commentFlow.draft?.frameId ?? commentFlow.floating?.frameId ?? null,
    keepLive: ui.keepLive,
    counting: options.counting,
    pageLeaving: status.pageLeaving,
    removed: (frameId) =>
      tellScreen('removed', frameId, {
        pointerLeft: (id) => ui.setPointerOver(id, false, false),
        status,
        sizes: boards,
        pins: commentFlow,
        working,
        tokenReads: editing.tokenReads,
        inspectors,
      }),
  });
  const { draftText, history, pageMoved } = useBoardHistory({
    boards,
    edits,
    actions,
    selection,
    layers,
    inSource: (t) => isInSource(t, sent),
    ledger: editing.ledger,
    takenBack: editing.takenBack,
    undone: (from, to) => editing.takenBack.undone(from, to),
    report: claude.report,
    typedLost: (typed) =>
      say(`The text you typed wasn't put in the draft, which changed meanwhile. Here it is to copy: "${typed}"`, true),
  });
  const newScreen = useNewScreen({
    boards,
    selection,
    checkpoint: history.checkpoint,
    reveal: actions.reveal,
    say,
    setTool: ui.setTool,
    worldAt: camera.worldAt,
    ask: claude.ask,
    noApp: options.config.noApp,
    unavailable: claude.runs.unavailable,
  });
  useTypingLetGo(docs, boards.board);
  const renameDoc = useDocRenaming({
    failed: say,
    moved: docs.moved,
    during: docs.during,
    renamed: docs.renamed,
    rewriteHistory: history.rewrite,
    renameCards: boards.renameDocCards,
  });
  return {
    draftText,
    history,
    newScreen,
    renameDoc,
    hears: {
      pageMoved,
      personActed: history.personActed,
      draftText: (frameId, page, change) => {
        history.checkpoint();
        return draftText.commit(frameId, page, change).catch(claude.report);
      },
      reloadScreen: (frameId) => {
        const page = boards.board?.frames.find((f) => f.id === frameId)?.path;
        if (page) actions.navigate(frameId, page);
      },
    } satisfies Partial<MessageContext>,
    does: { undo: history.undo, redo: history.redo } satisfies Partial<ActionContext>,
  };
}

/** What each of the board's hooks gives the ones after it. */
export interface BoardAreas {
  base: BoardShell;
  chosen: BoardSelection;
  undo: ReturnType<typeof useBoardUndo>;
}
