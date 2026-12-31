import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action } from '../shared/input.ts';
import { mentionable } from '../shared/mentions.ts';
import type { InspectMode } from '../shared/protocol.ts';
import { askTarget } from './askTarget.ts';
import { verifyingScreens } from './busyScreens.ts';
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
import { nameIndex } from './names.ts';
import { ownerSubject } from './ownerAsk.ts';
import { type Ready, readyOf } from './ready.ts';
import { mergePages } from './seenPages.ts';
import { type ShellEvents, shellEvents } from './shellEvents.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoardReports } from './useBoardReports.ts';
import { useBoardActing, useBoardSelection, useBoardShell, useBoardUndo } from './useBoardShell.ts';
import { useBoardViewShell } from './useBoardViewShell.ts';
import { useCanvasConfig } from './useCanvasConfig.ts';
import { useClaudeCommands } from './useClaudeCommands.ts';
import { useClaudeOnComponents, useClaudeShell } from './useClaudeShell.ts';
import { useCodeChanges } from './useCodeChanges.ts';
import { useCommentFlow } from './useCommentFlow.ts';
import { useComments } from './useComments.ts';
import type { Described } from './useDescribe.ts';
import { useDeviceWindows } from './useDeviceWindows.ts';
import { useDirectSwaps } from './useDirectSwaps.ts';
import { useDocs } from './useDocs.ts';
import { useDraftChanges } from './useDraftChanges.ts';
import { useEditing } from './useEditing.ts';
import { useInspectorSettings } from './useInspectorSettings.ts';
import { tellInstances } from './useInstances.ts';
import { useLatest } from './useLatest.ts';
import { useOwner } from './useOwner.ts';
import { usePointing } from './usePointing.ts';
import { usePrivateSetting } from './usePrivateSetting.ts';
import { useBoardProposals } from './useProposals.ts';
import { useRefreshOnTheme } from './useRefreshOnTheme.ts';
import { useScreenFocus } from './useScreenFocus.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useSimilar } from './useSimilar.ts';
import { useSimilarLetGo } from './useSimilarLetGo.ts';
import { useSnapshotReading } from './useSnapshotReading.ts';
import { useTrouble } from './useTrouble.ts';
import { useUiState } from './useUiState.ts';
import { useWorkedOn, useWorking } from './useWorking.ts';
import { plan } from './verify.ts';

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

  // Screens and shortcuts stay subscribed across renders, and what they do needs everything below: kept up to date at the end.
  const events = useRef<ShellEvents | null>(null);
  const run = (action: Action) => events.current?.run(action);
  const base = useBoardShell(config, uiHidden, (frameId, msg, from) => events.current?.onMessage(frameId, msg, from));
  const { boards, camera, inspectors, agents, activity, activityView } = base;
  const comments = useComments();
  const docs = useDocs(config.projectKey);
  const chosen = useBoardSelection(base, docs);
  const { selection, status, outline, screens } = chosen;
  const { active, elementSel } = selection;
  const { board, sizes, frames } = screens;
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
  useShortcuts(run, ui.setSpaceHeld);

  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = tool === 'interact' ? 'interact' : tool === 'comment' ? 'comment' : 'inspect';

  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(frames, status.titles, elementSel, edits.edits, editing.pages),
    [frames, status.titles, elementSel, edits.edits, editing.pages],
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
  const { actions, menuActions } = useBoardActing({ base, chosen, config, editing, docs, ui, say: trouble.say });
  const asking = useClaudeShell({
    config,
    screens,
    selection: selection.selection,
    actions,
    owner,
    uiHidden,
    setActivityOpen: activityView.setOpen,
  });
  const { claude, panels, components, instances } = asking;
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
  const agentMarks = useWorkedOn(claude.runs.turns, agents.status, agents.sayings, frames);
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
  const undo = useBoardUndo({
    base,
    chosen,
    actions,
    editing,
    docs,
    claude,
    ui,
    noApp: config.noApp,
    working: working.marks,
    commentOn: commentFlow.draft?.frameId ?? commentFlow.floating?.frameId ?? null,
    counting: similar.version + instances.version,
    say: trouble.say,
  });
  const { history, draftText } = undo;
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
  const onComponents = useClaudeOnComponents({
    config,
    asking,
    screens,
    selection,
    boards,
    outline,
    draftText,
    checkpoint: history.checkpoint,
    editing,
    similar,
    owner,
    say: trouble.say,
  });
  const { onLineDescribed } = useClaudeCommands({
    boards,
    camera,
    selection,
    inspectors,
    connected: status.connected,
    checkpoint: history.claudeCheckpoint,
    run,
    hideUi: ui.hideUi,
  });
  const onDescribed = (msg: Described) => {
    onProposalDescribed(msg);
    pointing.onDescribed(msg);
    onLineDescribed(msg);
    direct.onDescribed(msg);
  };
  const shown = useBoardViewShell({
    base,
    chosen,
    undo,
    ui,
    docs,
    names,
    commentFlow,
    panels,
    asked: claude.runs.approvals.length > 0,
    uiHiddenNow,
    theme,
    say: trouble.say,
  });

  const now = shellEvents(
    {
      ...base.hears,
      ...chosen.hears,
      ...undo.hears,
      ...shown.hears,
      commentFlow,
      edits,
      inSource: sending.inSource,
      sendSettings,
      pickedInPage: panels.pickedInPage,
      seePages: (links) => setSeenPages((seen) => mergePages(seen, links)),
      setPointerOver: ui.setPointerOver,
      working,
      setSpaceHeld: ui.setSpaceHeld,
      onMeasured: editing.onMeasured,
      onTokensRead: editing.onTokensRead,
      onRootChanged: editing.tokens.rootChanged,
      onDescribed,
      onCandidates: (msg) => {
        editing.reanchor.onCandidates(msg);
        similarLetGo.onCandidates(msg);
      },
      say: trouble.say,
      mode,
      interacting: tool === 'interact',
    },
    {
      ...base.does,
      ...chosen.does,
      ...undo.does,
      ...shown.does,
      actions,
      commentFlow,
      help: ui.help,
      setHelp: ui.setHelp,
      openDoc: (id) => ui.setOpenDoc({ id, edit: false }),
      tool,
      setTool,
      say: trouble.say,
      showThreads: panels.commentToolOn,
      toggleUi: ui.toggleUi,
    },
  );

  useLayoutEffect(() => {
    events.current = now;
  });

  const askingAbout = board && askTarget(selection.selection, board);
  return {
    ready: readyOf(board, base.drawn, active, origins),
    tidying: boards.tidying,
    seenPages,
    help: ui.help,
    closeHelp: () => ui.setHelp(false),
    domains: {
      config: configDomain(config, blocked, editing.probeNotes),
      view: viewDomain({ ...shown.view, run: now.run }),
      board: boardDomain({
        renameDoc: undo.renameDoc,
        newScreen: undo.newScreen,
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
        activity: activity.events,
        activityView,
        activityFailed: activity.failed,
      }),
      selection: selectionDomain(
        selection,
        ui,
        inspectors,
        similar,
        similarLetGo,
        owner,
        components.show,
        onComponents.reach,
        onComponents.make,
      ),
      components,
      outline: shown.outline,
      step: shown.step,
      edits: editsDomain(editing, ui, direct),
      comments: commentsDomain(comments, commentFlow, { me, names: mentionable(comments.threads, me) }),
      claude: claudeDomain(claude, ui, {
        ...agents,
        target: askingAbout,
        pickOption: onComponents.pickOption,
        moved: onComponents.moved,
        picked: onComponents.picked,
      }),
    },
  };
}
