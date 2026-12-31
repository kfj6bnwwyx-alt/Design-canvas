import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { mentionable } from '../shared/mentions.ts';
import type { InspectMode } from '../shared/protocol.ts';
import { useAgentSayings, useAgentStatus } from './AgentPresence.tsx';
import { askTarget } from './askTarget.ts';
import { type FrameModel, sizeOf } from './board.ts';
import { useInspectors } from './bridge.ts';
import { verifyingScreens } from './busyScreens.ts';
import { copyNameAsked } from './copyAsk.ts';
import { useDocRenaming } from './docRenaming.ts';
import {
  boardDomain,
  claudeDomain,
  commentsDomain,
  configDomain,
  editsDomain,
  type ShellDomains,
  selectionDomain,
  viewDomain,
} from './domains.ts';
import { isInSource, isVerified } from './editSending.ts';
import { frameHearing } from './frameHearing.ts';
import { type Layers, visibleBoard } from './layers.ts';
import { checkDoors, goToMoved, hearsCode } from './movedDoors.ts';
import { nameIndex } from './names.ts';
import { cellRef } from './optionRun.ts';
import { ownerSubject } from './ownerAsk.ts';
import { pressListKey } from './panelFocus.ts';
import { appLayout, componentInView } from './panels.ts';
import { type Ready, readyOf } from './ready.ts';
import { mergePages } from './seenPages.ts';
import { frameOfSelection, stillDrawn } from './selection.ts';
import { exploreDoors, optionDoors, sheetDoors } from './sheetDoors.ts';
import { type ShellEvents, shellEvents } from './shellEvents.ts';
import { useActivity } from './useActivity.ts';
import { useActivityView } from './useActivityView.ts';
import { useAskClaude } from './useAskClaude.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoard } from './useBoard.ts';
import { useBoardActions } from './useBoardActions.ts';
import { useBoardCamera } from './useBoardCamera.ts';
import { useBoardHistory } from './useBoardHistory.ts';
import { useBoardReports } from './useBoardReports.ts';
import { useCanvasConfig } from './useCanvasConfig.ts';
import { useClipboardEvents } from './useClipboardEvents.ts';
import { useCodeChanges } from './useCodeChanges.ts';
import { useCommentFlow } from './useCommentFlow.ts';
import { useComments } from './useComments.ts';
import { useComponentOptions } from './useComponentOptions.ts';
import { useComponentReach } from './useComponentReach.ts';
import { useComponentSheet } from './useComponentSheet.ts';
import { useComponents } from './useComponents.ts';
import { useContextMenu } from './useContextMenu.ts';
import type { Described } from './useDescribe.ts';
import { useDeviceWindows } from './useDeviceWindows.ts';
import { useDirectSwaps } from './useDirectSwaps.ts';
import { useDocPlacing } from './useDocPlacing.ts';
import { useDocs } from './useDocs.ts';
import { useDraftChanges } from './useDraftChanges.ts';
import { useEditing } from './useEditing.ts';
import { useFitOnLoad } from './useFitOnLoad.ts';
import { useFrameStatus } from './useFrameStatus.ts';
import { useHeadingCommands } from './useHeadingCommands.ts';
import { useInspectorSettings } from './useInspectorSettings.ts';
import { tellInstances, useInstances } from './useInstances.ts';
import { useKeptScreen } from './useKeptScreen.ts';
import { useLatest } from './useLatest.ts';
import { useLayers } from './useLayers.ts';
import { useLayersTab } from './useLayersTab.ts';
import { useLeftPages } from './useLeftPages.ts';
import { useLineCommands } from './useLineCommands.ts';
import { useMakeComponent } from './useMakeComponent.ts';
import { useMenuClipboard } from './useMenuClipboard.ts';
import { useMovedCheck } from './useMovedCheck.ts';
import { useNewScreen } from './useNewScreen.ts';
import { useNoteCommands } from './useNoteCommands.ts';
import { useOptionCheck } from './useOptionCheck.ts';
import { useOptions } from './useOptions.ts';
import { useOutline } from './useOutline.ts';
import { useOwner } from './useOwner.ts';
import { usePanelShift } from './usePanelShift.ts';
import { usePanels } from './usePanels.ts';
import { usePointing } from './usePointing.ts';
import { usePrivateSetting } from './usePrivateSetting.ts';
import { useBoardProposals } from './useProposals.ts';
import { useRefreshOnTheme } from './useRefreshOnTheme.ts';
import { useResting } from './useResting.ts';
import { useScreenCommands } from './useScreenCommands.ts';
import { useScreenFocus } from './useScreenFocus.ts';
import { useSelection } from './useSelection.ts';
import { behindDialog, useShortcuts } from './useShortcuts.ts';
import { useSimilar } from './useSimilar.ts';
import { useSimilarLetGo } from './useSimilarLetGo.ts';
import { useSnapshotReading } from './useSnapshotReading.ts';
import { useSnapshotRequests } from './useSnapshotRequests.ts';
import { useStepThrough } from './useStepThrough.ts';
import { useTrouble } from './useTrouble.ts';
import { useUiState } from './useUiState.ts';
import { useWorkedOn, useWorking } from './useWorking.ts';
import { plan } from './verify.ts';
import type { Box } from './viewport.ts';

const NO_FRAMES: FrameModel[] = [];
const NO_TOKEN_FILES: Record<string, string[]> = {};

/** What App draws from: each area takes the domains it needs. */
interface ShellView {
  /** Null until there's a board to draw. */
  ready: Ready | null;
  tidying: boolean;
  /** Pages the screens link to, to suggest. */
  seenPages: string[];
  help: boolean;
  closeHelp: () => void;
  domains: ShellDomains;
}

/** The shell's state and what can be done with it: every hook, wired to the ones it needs. */
export function useShell(): ShellView {
  const config = useCanvasConfig();
  const { target, origins, safe, me, project, context } = config;
  const ui = useUiState();
  const [seenPages, setSeenPages] = useState<string[]>([]);
  const { tool, setTool, uiHidden } = ui;
  const uiHiddenNow = useLatest(uiHidden);
  const theme = context?.theme && context.theme.kind !== 'media' ? context.theme : null;
  const blocked = useBlockedNotices(!!safe);
  const trouble = useTrouble();
  usePrivateSetting(trouble);

  const boards = useBoard(target, config.projectKey);
  const agentStatus = useAgentStatus();
  const sayings = useAgentSayings();
  const { board, sizes } = boards;
  const { layers, show, toggle } = useLayers(target);
  // What's drawn: the board less anything hidden from view.
  const drawn = useMemo(() => board && visibleBoard(board, layers), [board, layers]);
  const { viewport, toolbar, camera } = useBoardCamera(uiHidden);
  // Screens and shortcuts stay subscribed across renders, and what they do needs everything below: kept up to date at the end.
  const events = useRef<ShellEvents | null>(null);
  const inspectors = useInspectors(origins, (frameId, msg, from) => events.current?.onMessage(frameId, msg, from));
  const { events: activity, failed: activityFailed } = useActivity();
  const activityView = useActivityView(config.projectKey, activity);
  const comments = useComments();
  const docs = useDocs(config.projectKey);
  const status = useFrameStatus();
  useEffect(() => frameHearing.onSilent(status.pageLeaving), [status.pageLeaving]);
  useLeftPages(status.connected, boards.pageLoaded);
  const { selection, kept } = useKeptScreen(useSelection(board, inspectors), board?.frames);
  const { active, elementSel } = selection;
  const menu = useContextMenu(selection.selectItem, selection.canvasSel, camera.stop);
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
    tokenFiles: config.context?.tokenFiles ?? NO_TOKEN_FILES,
    context: config.context,
    deployed: config.deployed,
    trouble,
  });
  const { edits, sending } = editing;
  useShortcuts((action) => events.current?.run(action), ui.setSpaceHeld);

  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = tool === 'interact' ? 'interact' : tool === 'comment' ? 'comment' : 'inspect';

  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(board?.frames ?? NO_FRAMES, status.titles, elementSel, edits.edits, editing.pages),
    [board?.frames, status.titles, elementSel, edits.edits, editing.pages],
  );
  useBoardReports(board, names, sizes, docs.bySlug);

  const sendInspectorSettings = useInspectorSettings(
    inspectors,
    board?.frames,
    mode,
    theme,
    ui.themeChoice,
    !ui.allMotion,
  );
  useRefreshOnTheme(editing.tokens.refresh, ui.themeChoice);
  const sendFocus = useScreenFocus(inspectors, selection.selection, mode, frames);
  useDeviceWindows(inspectors, board?.frames);
  const similarLetGo = useSimilarLetGo(inspectors, frames, selection.selection);
  const similarGaveUp = (frameId: string) => {
    similarLetGo.gaveUp(frameId);
    selection.elementGone(frameId);
  };
  const similar = useSimilar(inspectors, frames, elementSel, names, similarGaveUp, editing.pages);
  const sendSettings = (frameId: string) => {
    sendInspectorSettings(frameId);
    sendFocus(frameId);
    similar.tell(frameId);
    tellInstances(inspectors, frameId);
  };
  const owner = useOwner(ownerSubject(elementSel, frames, config));
  const snapshots = useSnapshotReading(status.connected, selection);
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
    setOpenDoc: ui.setOpenDoc,
    docs,
    pageLeaving: status.pageLeaving,
    onDraftAdded: ui.focusAsk,
    onFailed: trouble.say,
  });
  useClipboardEvents({
    selected: () => selection.canvasSel,
    copy: actions.copySelected,
    paste: actions.pasteAtPointer,
    tell: trouble.say,
    project: () => config.projectKey ?? null,
    behindDialog,
  });
  const menuActions = useMenuClipboard(actions, trouble.say, config.projectKey ?? null);
  // Claude opens its panel, and whether it can run decides whether that panel starts open: each needs the other.
  const summonClaude = useRef(() => {});
  const claude = useAskClaude(() => summonClaude.current(), actions.reloadPage, config.projectKey ?? null);
  const panels = usePanels(claude.runs.heard ? !claude.runs.unavailable : null, ui.uiHidden);
  // What brings the panel up is in the conversation, so Activity comes off it.
  summonClaude.current = () => {
    activityView.setOpen(false);
    panels.summonClaude();
  };
  const components = useComponents(config.componentsOn, panels.view === 'components', () =>
    panels.showRight('components'),
  );
  const boardFrames = useLatest(frames);
  const boardDoors = sheetDoors({ frames, actions, claude });
  const sheet = useComponentSheet({
    on: config.componentsOn,
    showing: componentInView(true, panels, ui.uiHidden) === true,
    open: components.openId,
    turns: claude.runs.turns,
    heard: claude.runs.heard,
    doors: boardDoors,
  });
  const options = useComponentOptions({
    turns: claude.runs.turns,
    sheet,
    doors: exploreDoors(boardDoors, {
      frames: () => boardFrames.current,
      selection: selection.selection,
      owner,
    }),
  });
  const inView = componentInView(components.open, panels, ui.uiHidden);
  const instances = useInstances(inspectors, frames, inView);
  const direct = useDirectSwaps({
    allowed: config.direct,
    project: config.projectKey,
    edits: edits.edits,
    sent: editing.sentEdits.sent,
    held: sending.held,
    frames,
    connected: status.connected,
    inspectors,
    working: claude.runs.working,
    say: trouble.say,
  });
  useDraftChanges(actions.reloadPage);
  useCodeChanges();
  const verifying = useMemo(
    // On a deployed site an applied edit waits for a deploy, for days perhaps: its screens aren't in use meanwhile.
    () =>
      verifyingScreens(
        config.deployed ? [] : edits.edits,
        editing.sentEdits.sent,
        frames,
        status.connected,
        (t, shown, connected) => plan(t, shown, connected, undefined, editing.pages),
      ),
    [config.deployed, edits.edits, editing.sentEdits.sent, frames, status.connected, editing.pages],
  );
  // What Claude is working on is followed with the comment pins, so the flow comes after the run it follows.
  const agentMarks = useWorkedOn(claude.runs.turns, agentStatus, sayings, frames);
  const commentFlow = useCommentFlow({
    frames: board?.frames,
    docs: board?.docs,
    connectors: board?.connectors,
    sizes,
    connected: snapshots.pinnable,
    reading: snapshots.reading,
    activeFrame: active,
    comments,
    camera,
    inspectors,
    agentMarks,
    tool,
    setTool,
    panels,
  });
  const working = useWorking({
    worked: agentMarks,
    rects: commentFlow.pinRects,
    frames,
    connected: status.connected,
    inspectors,
    verifying,
  });
  useResting({
    frames,
    sizes,
    getView: camera.getView,
    viewport,
    selection: selection.selection,
    edits: edits.edits,
    pages: editing.pages,
    verified: (t) => isVerified(t, editing.sentEdits.sent),
    sent: editing.sentEdits.sent,
    snapshotAgain: (frameId) => inspectors.send(frameId, { type: 'snapshot-again' }),
    working: working.marks,
    layered: boards.layered,
    commentOn: commentFlow.draft?.frameId ?? commentFlow.floating?.frameId ?? null,
    keepLive: ui.keepLive,
    counting: similar.version + instances.version,
    pageLeaving: status.pageLeaving,
  });
  const { draftText, history, pageMoved } = useBoardHistory({
    boards,
    edits,
    actions,
    selection,
    layers,
    inSource: (t) => isInSource(t, editing.sentEdits.sent),
    ledger: editing.ledger,
    takenBack: editing.takenBack,
    undone: (from, to) => editing.takenBack.undone(from, to),
    report: claude.report,
    typedLost: (typed) =>
      trouble.say(
        `The text you typed wasn't put in the draft, which changed meanwhile. Here it is to copy: "${typed}"`,
        true,
      ),
  });
  const newScreen = useNewScreen({
    boards,
    selection,
    checkpoint: history.checkpoint,
    reveal: actions.reveal,
    say: trouble.say,
    setTool,
    worldAt: camera.worldAt,
    ask: claude.ask,
    noApp: config.noApp,
    unavailable: claude.runs.unavailable,
  });
  const renameDoc = useDocRenaming({
    failed: trouble.say,
    moved: docs.moved,
    during: docs.during,
    renamed: docs.renamed,
    rewriteHistory: history.rewrite,
    renameCards: boards.renameDocCards,
  });
  const onProposalDescribed = useBoardProposals({
    frames,
    names,
    active,
    inspectors,
    boards,
    edits,
    actions,
    tell: trouble.say,
  });
  const pointing = usePointing(inspectors, status.connected);
  const reach = useComponentReach({
    owner,
    selected: elementSel,
    inspectors,
    frames,
    edits: {
      ...edits,
      list: edits.edits,
      pages: editing.pages,
      isVerified: (t) => isVerified(t, editing.sentEdits.sent),
    },
    checkpoint: history.checkpoint,
  });
  const hears = hearsCode(config);
  const doors = useMemo(
    () =>
      checkDoors(
        inspectors,
        () => boardFrames.current,
        () => hears,
      ),
    [inspectors, boardFrames, hears],
  );
  const moved = useMovedCheck({
    turns: claude.runs.turns,
    heard: claude.runs.heard,
    project: config.projectKey ?? null,
    doors,
    goTo: (row) => goToMoved(row, outline, inspectors),
  });
  const picked = useOptionCheck({
    turns: claude.runs.turns,
    heard: claude.runs.heard,
    project: config.projectKey ?? null,
    doors: optionDoors(doors, () => boardFrames.current, origins),
    ask: claude.ask,
    plan: boardDoors.plan,
  });
  const goToCell = (frameId: string, cell: string) =>
    goToMoved({ frameId, now: cellRef(cell).selector }, outline, inspectors);
  const make = useMakeComponent({
    moved,
    selected: elementSel,
    owner,
    similar,
    frames,
    inspectors,
    ask: claude.ask,
    say: trouble.say,
    showControls: () => panels.showRight('controls'),
    unavailable: claude.runs.unavailable,
    componentsOn: config.componentsOn,
  });
  const onLineDescribed = useLineCommands({ boards, inspectors, checkpoint: history.claudeCheckpoint });
  const onDescribed = (msg: Described) => {
    onProposalDescribed(msg);
    pointing.onDescribed(msg);
    onLineDescribed(msg);
    direct.onDescribed(msg);
  };
  useSnapshotRequests({ boards, connected: status.connected });
  useNoteCommands({
    boards,
    view: () => ({ center: camera.worldCenter(), view: camera.safeView() }),
    checkpoint: history.claudeCheckpoint,
  });
  useHeadingCommands({
    boards,
    view: () => ({ center: camera.worldCenter() }),
    checkpoint: history.claudeCheckpoint,
  });
  useScreenCommands({
    boards,
    selection,
    checkpoint: history.claudeCheckpoint,
    run: (action) => events.current?.run(action),
    hideUi: ui.hideUi,
  });
  const pickOption = useOptions({
    frames,
    working: claude.runs.working,
    checkpoint: history.checkpoint,
    removeFrames: boards.removeFrames,
    updateFrame: boards.updateFrame,
    discardVariant: sending.discardVariant,
    sendVersion: sending.sendVersion,
    readDraft: draftText.read,
    replaceDraft: draftText.replace,
    select: (id) => selection.selectItem({ kind: 'frame', id }),
    ask: claude.ask,
    changeComponent: picked.change,
  });
  const { refit } = useFitOnLoad(drawn, sizes, camera, uiHidden);
  const outline = useOutline({
    board,
    docs: docs.bySlug,
    sizes,
    camera,
    selection: selection.selection,
    selectItem: selection.selectItem,
    show,
  });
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
    screens: () => (drawn?.frames ?? NO_FRAMES).map(boxOf),
    chosen: () => {
      const id = frameOfSelection(selection.selection);
      const frame = drawn?.frames.find((f) => f.id === id);
      return frame ? boxOf(frame) : null;
    },
  });

  // Something hidden lets go of the selection and any open comment.
  const toggleLayer = (layer: keyof Layers) => {
    const next = toggle(layer);
    if (next[layer]) return;
    if (layer === 'comments') commentFlow.closeFloating();
    if (board && !stillDrawn(selection.selection, visibleBoard(board, next), sizes)) selection.setSelection(null);
  };

  const elementTree = useLayersTab({
    board,
    sizes,
    titles: status.titles,
    selection: selection.selection,
    kept,
    selectItem: selection.selectItem,
    panels,
    hidden,
    inspectors,
    camera,
    stage: () => viewport.current?.getBoundingClientRect() ?? null,
  });

  const now = shellEvents(
    {
      boards,
      camera,
      commentFlow,
      edits,
      selection,
      status,
      inspectors,
      origins,
      stage: viewport.current,
      inSource: sending.inSource,
      sendSettings,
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
      pickedInPage: panels.pickedInPage,
      seePages: (links) => setSeenPages((seen) => mergePages(seen, links)),
      setPointerOver: ui.setPointerOver,
      working,
      setSpaceHeld: ui.setSpaceHeld,
      onMeasured: editing.onMeasured,
      onTokensRead: editing.onTokensRead,
      onRootChanged: editing.tokens.rootChanged,
      onTreeRead: elementTree.onTreeRead,
      onTreeChanged: elementTree.onTreeChanged,
      onPageReady: elementTree.onPageReady,
      onElementSelected: elementTree.onSelected,
      onDescribed,
      onCandidates: (msg) => {
        editing.reanchor.onCandidates(msg);
        similarLetGo.onCandidates(msg);
      },
      openMenu: menu.openMenu,
      say: trouble.say,
      mode,
      interacting: tool === 'interact',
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
      openDoc: (id) => ui.setOpenDoc({ id, edit: false }),
      stage: viewport.current,
      openMenu: menu.openMenu,
      closeMenu: menu.closeMenu,
      tool,
      setTool,
      say: trouble.say,
      show,
      showThreads: panels.commentToolOn,
      toggleUi: ui.toggleUi,
      toggleOutline: () => pressListKey(panels, hidden),
      stepping: step.open,
      stepThrough: startStepping,
      copyName: () =>
        copyNameAsked({
          selection: selection.selection,
          names,
          frames: board?.frames ?? NO_FRAMES,
          // The menu shows the interface and then runs what it was made with, so this is read as it is now.
          hidden: uiHiddenNow.current,
          ask: () => {
            panels.showRight('controls');
            ui.signalCopy();
          },
          failed: trouble.say,
        }),
    },
  );

  useLayoutEffect(() => {
    events.current = now;
  });

  const asking = board && askTarget(selection.selection, board);
  return {
    ready: readyOf(board, drawn, active, origins),
    tidying: boards.tidying,
    seenPages,
    help: ui.help,
    closeHelp: () => ui.setHelp(false),
    domains: {
      config: configDomain(config, blocked, editing.probeNotes),
      view: viewDomain({
        frame: { viewport, toolbar, camera },
        ui: { ...ui, uiHidden: hidden },
        history,
        menu,
        panels,
        theme,
        layers,
        show,
        toggleLayer,
        run: now.run,
      }),
      board: boardDomain({
        renameDoc,
        newScreen,
        snapshotBack: now.snapshotBack,
        trouble,
        boards,
        actions: menuActions,
        inspectors,
        ui,
        docs,
        target,
        connected: status.connected,
        pointing: pointing.pointing,
        lineRects: commentFlow.pinRects,
        working: working.marks,
        names,
        activity,
        activityView,
        activityFailed,
      }),
      selection: selectionDomain(selection, ui, inspectors, similar, similarLetGo, owner, components.show, reach, make),
      components: { ...components, instances, sheet, options },
      outline: { ...outline, ...placing, tree: elementTree.tree },
      step,
      edits: editsDomain(editing, ui, direct),
      comments: commentsDomain(comments, commentFlow, { me, names: mentionable(comments.threads, me) }),
      claude: claudeDomain(claude, ui, {
        status: agentStatus,
        sayings,
        target: asking,
        pickOption,
        moved,
        picked: { ...picked, goTo: goToCell },
      }),
    },
  };
}
