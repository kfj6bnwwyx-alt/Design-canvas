import { useLayoutEffect, useRef, useState } from 'react';
import type { Action } from '../shared/input.ts';
import { mentionable } from '../shared/mentions.ts';
import { askTarget } from './askTarget.ts';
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
import { type Ready, readyOf } from './ready.ts';
import { mergePages } from './seenPages.ts';
import { type ShellEvents, shellEvents } from './shellEvents.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoardActing, useBoardSelection, useBoardShell, useBoardUndo } from './useBoardShell.ts';
import { useBoardViewShell } from './useBoardViewShell.ts';
import { useCanvasConfig } from './useCanvasConfig.ts';
import { useClaudeCommands } from './useClaudeCommands.ts';
import { useClaudeOnComponents, useClaudeShell } from './useClaudeShell.ts';
import { useCommentFlow } from './useCommentFlow.ts';
import { useComments } from './useComments.ts';
import type { Described } from './useDescribe.ts';
import { useDocs } from './useDocs.ts';
import { useEditsInSource, useEditsShell, useEditsTold } from './useEditsShell.ts';
import { useLatest } from './useLatest.ts';
import { usePointing } from './usePointing.ts';
import { usePrivateSetting } from './usePrivateSetting.ts';
import { useBoardProposals } from './useProposals.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useTrouble } from './useTrouble.ts';
import { useUiState } from './useUiState.ts';
import { useWorkedOn, useWorking } from './useWorking.ts';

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
  const { target, origins, safe, me } = config;
  const ui = useUiState();
  const [seenPages, setSeenPages] = useState<string[]>([]);
  const { tool, setTool, uiHidden } = ui;
  const uiHiddenNow = useLatest(uiHidden);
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
  const { active } = selection;
  const { board, sizes, frames } = screens;
  const made = useEditsShell({ config, screens, status, selection, scoped: ui.scoped, trouble });
  const { editing, names } = made;
  useShortcuts(run, ui.setSpaceHeld);
  const told = useEditsTold({ made, config, ui, screens, selection, docs: docs.bySlug });
  const { similar, similarLetGo, owner, snapshots } = told;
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
  const { direct, verifying } = useEditsInSource({
    config,
    editing,
    screens,
    working: claude.runs.working,
    reloadPage: actions.reloadPage,
    say: trouble.say,
  });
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
    edits: editing.edits,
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
    theme: told.theme,
    say: trouble.say,
  });

  const now = shellEvents(
    {
      ...base.hears,
      ...chosen.hears,
      ...made.hears,
      ...told.hears,
      ...undo.hears,
      ...shown.hears,
      commentFlow,
      pickedInPage: panels.pickedInPage,
      seePages: (links) => setSeenPages((seen) => mergePages(seen, links)),
      setPointerOver: ui.setPointerOver,
      working,
      setSpaceHeld: ui.setSpaceHeld,
      onDescribed,
      say: trouble.say,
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
