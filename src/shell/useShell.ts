import { useLayoutEffect, useMemo, useRef } from 'react';
import { mentionable } from '../shared/mentions.ts';
import type { InspectMode } from '../shared/protocol.ts';
import { useAgentStatus } from './AgentPresence.tsx';
import { askTarget } from './askTarget.ts';
import type { BoardAreaProps } from './BoardArea.tsx';
import type { FrameModel } from './board.ts';
import { useInspectors } from './bridge.ts';
import { type Layers, visibleBoard } from './layers.ts';
import { nameIndex } from './names.ts';
import type { PanelProps } from './Panel.tsx';
import { type Ready, readyOf } from './ready.ts';
import { stillDrawn } from './selection.ts';
import { type ShellEvents, shellEvents } from './shellEvents.ts';
import { useActivity } from './useActivity.ts';
import { useAskClaude } from './useAskClaude.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoard } from './useBoard.ts';
import { useBoardActions } from './useBoardActions.ts';
import { useBoardCamera } from './useBoardCamera.ts';
import { useBoardHistory } from './useBoardHistory.ts';
import { useBoardReports } from './useBoardReports.ts';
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

/** What App draws from: each area's props are checked against what it declares it needs. */
export interface ShellView {
  /** Null until there's a board to draw. */
  ready: Ready | null;
  uiHidden: boolean;
  tidying: boolean;
  help: boolean;
  closeHelp: () => void;
  board: Omit<BoardAreaProps, 'ready'>;
  panel: Omit<PanelProps, 'ready'>;
}

/** The shell's state and what can be done with it: every hook, wired to the ones it needs. */
export function useShell(): ShellView {
  const config = useCanvasConfig();
  const { target, origins, safe, me, project, context } = config;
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
  const { viewport, toolbar, camera } = useBoardCamera(uiHidden);
  // Screens and shortcuts stay subscribed across renders, and what they do needs everything below: kept up to date at the end.
  const events = useRef<ShellEvents | null>(null);
  const inspectors = useInspectors(origins, (frameId, msg) => events.current?.onMessage(frameId, msg));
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
  useShortcuts((action) => events.current?.run(action), ui.setSpaceHeld);

  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = tool === 'interact' ? 'interact' : tool === 'comment' ? 'comment' : 'inspect';

  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(board?.frames ?? NO_FRAMES, status.titles, elementSel, edits.edits),
    [board?.frames, status.titles, elementSel, edits.edits],
  );
  useBoardReports(board, names, sizes);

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
    origins,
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
  const { draftText, history } = useBoardHistory({ boards, edits, actions, selection, layers, report: claude.report });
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

  const now = shellEvents(
    {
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
        draftText.commit(frameId, page, change).catch(claude.report);
      },
      // Selecting an element shows its properties, but mustn't take Claude's conversation away mid-run.
      setPanelView: (view) => {
        if (!claude.runs.working) setPanelView(view);
      },
      setPointerOver: ui.setPointerOver,
      working,
      setSpaceHeld: ui.setSpaceHeld,
      onMeasured: editing.onMeasured,
      onDescribed,
    },
    {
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
    },
  );

  useLayoutEffect(() => {
    events.current = now;
  });

  const asking = board && askTarget(selection.selection, board);
  const mentionNames = mentionable(comments.threads, me);
  const connected = status.connected;
  return {
    ready: readyOf(board, drawn, active, origins),
    // Hiding the interface doesn't hide that Claude is waiting for a yes.
    uiHidden: ui.uiHidden && !claude.runs.approvals.length,
    tidying: boards.tidying,
    help: ui.help,
    closeHelp: () => ui.setHelp(false),
    board: {
      config,
      blocked,
      viewport,
      toolbar,
      camera,
      ui,
      boards,
      selection,
      actions,
      inspectors,
      comments,
      commentFlow,
      connected,
      claude,
      agentStatus,
      working: working.marks,
      layers,
      show,
      toggleLayer,
      history,
      theme,
      run: now.run,
      pickOption,
      mentionNames,
      asking,
    },
    panel: {
      target,
      connected,
      names,
      activity,
      run: now.run,
      ui,
      boards,
      selection,
      editing,
      actions,
      inspectors,
      comments,
      commentFlow,
      claude,
      asking,
      me,
      mentionNames,
    },
  };
}
