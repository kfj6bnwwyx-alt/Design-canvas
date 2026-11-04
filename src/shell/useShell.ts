import { useMemo, useRef } from 'react';
import type { Action } from '../shared/input.ts';
import { mentionable } from '../shared/mentions.ts';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { useAgentStatus } from './AgentPresence.tsx';
import { askTarget } from './askTarget.ts';
import type { Board, FrameModel } from './board.ts';
import { useInspectors } from './bridge.ts';
import { runCanvasAction } from './canvasActions.ts';
import { handleInspectorMessage } from './inspectorMessages.ts';
import { type Layers, visibleBoard } from './layers.ts';
import { nameIndex } from './names.ts';
import { stillDrawn } from './selection.ts';
import { useActivity } from './useActivity.ts';
import { useAskClaude } from './useAskClaude.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoard } from './useBoard.ts';
import { useBoardActions } from './useBoardActions.ts';
import { useBoardHistory } from './useBoardHistory.ts';
import { useBoardReports } from './useBoardReports.ts';
import { useCamera } from './useCamera.ts';
import { useCanvasConfig } from './useCanvasConfig.ts';
import { useCommentFlow } from './useCommentFlow.ts';
import { useComments } from './useComments.ts';
import { useEditing } from './useEditing.ts';
import { useFitOnLoad } from './useFitOnLoad.ts';
import { useFrameStatus } from './useFrameStatus.ts';
import { useInspectorSettings } from './useInspectorSettings.ts';
import { useLayers } from './useLayers.ts';
import { useOptions } from './useOptions.ts';
import { useBoardProposals } from './useProposals.ts';
import { useSelection } from './useSelection.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useUiState } from './useUiState.ts';
import { useWorking } from './useWorking.ts';

const NO_FRAMES: FrameModel[] = [];

/** Breathing room between fitted content and the floating toolbar. */
const TOOLBAR_GAP = 8;

/** The shell's state and what can be done with it: every hook, wired to the ones it needs. It holds no logic of its own. */
export function useShell() {
  const viewport = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const config = useCanvasConfig();
  const { target, appOrigin, safe, me, project, context } = config;
  const ui = useUiState();
  const { tool, setTool, uiHidden, setPanelView } = ui;
  const theme = context?.theme && context.theme.kind !== 'media' ? context.theme : null;
  const blocked = useBlockedNotices(!!safe);

  const boards = useBoard(target);
  const agentStatus = useAgentStatus();
  const { board, sizes } = boards;
  const { layers, show, toggle } = useLayers(target);
  // What's drawn: the board less anything hidden from view.
  const drawn = useMemo(() => board && visibleBoard(board, layers), [board, layers]);
  // Fitting keeps clear of the floating toolbar, measured rather than assumed.
  // Layout offsets ignore the slide-in transform, so this holds mid-animation too.
  const camera = useCamera(viewport, () => {
    const bar = toolbar.current;
    const stage = viewport.current;
    return uiHidden || !bar || !stage ? 0 : stage.clientHeight - bar.offsetTop + TOOLBAR_GAP;
  });
  const inspectors = useInspectors(appOrigin, onMessage);
  const activity = useActivity();
  const comments = useComments();
  const status = useFrameStatus();
  const selection = useSelection(board, inspectors);
  const { active, elementSel } = selection;
  const frames = board?.frames ?? NO_FRAMES;
  const editing = useEditing({
    board,
    frames,
    inspectors,
    project,
    target,
    status,
    selection,
    scoped: ui.scoped,
  });
  const { edits, sending } = editing;
  useShortcuts(run, ui.setSpaceHeld);

  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = tool === 'interact' ? 'interact' : tool === 'comment' ? 'comment' : 'inspect';

  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(board?.frames ?? NO_FRAMES, status.titles, elementSel, edits.edits),
    [board?.frames, status.titles, elementSel, edits.edits],
  );
  useBoardReports(board, names);

  const sendSettings = useInspectorSettings(inspectors, board?.frames, mode, theme, ui.themeChoice);
  const commentFlow = useCommentFlow({
    frames: board?.frames,
    sizes,
    connected: status.connected,
    activeFrame: active,
    comments,
    camera,
    inspectors,
    tool,
    setTool,
    setPanelView,
  });
  const actions = useBoardActions({
    boards,
    camera,
    selection,
    edits,
    sending,
    inspectors,
    appOrigin,
    show,
    setTool,
    setEditingNote: ui.setEditingNote,
    pageLeaving: status.pageLeaving,
    onDraftAdded: ui.focusAsk,
  });
  const claude = useAskClaude(setPanelView, actions.reloadPage);
  const working = useWorking({
    turns: claude.runs.turns,
    status: agentStatus,
    frames,
    connected: status.connected,
    inspectors,
  });
  const { draftText, history } = useBoardHistory({ boards, edits, actions, selection, layers });
  const onDescribed = useBoardProposals({ frames, names, active, inspectors, boards, edits, actions });
  const pickOption = useOptions({
    frames,
    checkpoint: history.checkpoint,
    removeFrames: boards.removeFrames,
    updateFrame: boards.updateFrame,
    discardVariant: sending.discardVariant,
    sendVersion: sending.sendVersion,
    readDraft: draftText.read,
    replaceDraft: draftText.replace,
    select: (id) => selection.selectItem({ kind: 'frame', id }),
    ask: claude.ask,
  });
  useFitOnLoad(drawn, sizes, camera, uiHidden);

  // Something hidden lets go of the selection and any open comment.
  const toggleLayer = (layer: keyof Layers) => {
    const next = toggle(layer);
    if (next[layer]) return;
    if (layer === 'comments') commentFlow.closeFloating();
    if (board && !stillDrawn(selection.selection, visibleBoard(board, next), sizes)) selection.setSelection(null);
  };

  // Read through a ref by the bridge, so it always sees the current render's state.
  function onMessage(frameId: string, msg: InspectorMessage) {
    handleInspectorMessage(frameId, msg, {
      boards,
      camera,
      commentFlow,
      edits,
      selection,
      status,
      inspectors,
      stage: viewport.current,
      inSource: sending.inSource,
      sendSettings,
      draftText: (frameId, page, change) => {
        history.checkpoint();
        draftText.commit(frameId, page, change).catch(() => {});
      },
      // Selecting an element shows its properties, but mustn't take Claude's conversation away mid-run.
      setPanelView: (view) => setPanelView((now) => (now === 'claude' ? now : view)),
      setPointerOver: ui.setPointerOver,
      working,
      setSpaceHeld: ui.setSpaceHeld,
      run,
      onMeasured: editing.onMeasured,
      onDescribed,
    });
  }

  function run(action: Action) {
    runCanvasAction(action, {
      boards,
      actions,
      camera,
      commentFlow,
      selection,
      inspectors,
      drawn,
      sizes,
      help: ui.help,
      setHelp: ui.setHelp,
      undo: history.undo,
      redo: history.redo,
      setTool,
      show,
      toggleUi: ui.toggleUi,
      // The panel's name control does the copying, with its own feedback.
      copyName: () => {
        const kind = selection.selection?.kind;
        if (kind === 'element' || kind === 'frame') ui.signalCopy();
      },
    });
  }

  return {
    viewport,
    toolbar,
    config,
    ui,
    theme,
    blocked,
    boards,
    agentStatus,
    working,
    layers,
    show,
    toggleLayer,
    drawn,
    camera,
    inspectors,
    activity,
    comments,
    status,
    selection,
    editing,
    names,
    commentFlow,
    actions,
    claude,
    history,
    pickOption,
    mentionNames: mentionable(comments.threads, me),
    asking: board && askTarget(selection.selection, board),
    run,
  };
}

export type Shell = ReturnType<typeof useShell>;

/** What the shell can't draw without. */
export interface Ready {
  board: Board;
  drawn: Board;
  active: FrameModel;
  appOrigin: string;
}

export function readyOf({ boards, drawn, selection, config }: Shell): Ready | null {
  const { board } = boards;
  const { active } = selection;
  const { appOrigin } = config;
  return board && drawn && active && appOrigin ? { board, drawn, active, appOrigin } : null;
}
