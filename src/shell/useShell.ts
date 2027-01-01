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
import { type ShellEvents, type ShellHears, shellEvents } from './shellEvents.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoardActing, useBoardSelection, useBoardShell, useBoardUndo } from './useBoardShell.ts';
import { useBoardViewShell } from './useBoardViewShell.ts';
import { useCanvasConfig } from './useCanvasConfig.ts';
import { useClaudeCommands } from './useClaudeCommands.ts';
import { useClaudeOnComponents, useClaudeShell } from './useClaudeShell.ts';
import { useCommentsShell, useThreadsAndDocs } from './useCommentsShell.ts';
import { useEditsInSource, useEditsShell, useEditsTold } from './useEditsShell.ts';
import { useLatest } from './useLatest.ts';
import { usePointing } from './usePointing.ts';
import { usePrivateSetting } from './usePrivateSetting.ts';
import { useBoardProposals } from './useProposals.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useTrouble } from './useTrouble.ts';
import { useUiState } from './useUiState.ts';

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

/**
 * The shell's state and what can be done with it: the areas, each handed what it needs of the others. An area is more
 * than one hook where what it needs comes later, so that effects run in the order they always have (shellOrder.test.ts).
 * `hears` and `does` are each one's share of what a screen's message and a shortcut work through.
 */
export function useShell(): ShellView {
  const config = useCanvasConfig();
  const { target, me } = config;
  const ui = useUiState();
  const uiHiddenNow = useLatest(ui.uiHidden);
  const [seenPages, setSeenPages] = useState<string[]>([]);
  const blocked = useBlockedNotices(!!config.safe);
  const trouble = useTrouble();
  const { say } = trouble;
  usePrivateSetting(trouble);

  // One of the two loops here (the other is Claude's panel, `summonClaude` in useClaudeShell.ts). Screens and shortcuts
  // stay subscribed across renders, and what they do needs everything below: kept up to date at the end.
  const events = useRef<ShellEvents | null>(null);
  const run = (action: Action) => events.current?.run(action);
  const base = useBoardShell(config, ui.uiHidden, (id, msg, from) => events.current?.onMessage(id, msg, from));
  const { boards, camera, inspectors, agents, activityView } = base;
  const { comments, docs } = useThreadsAndDocs(config.projectKey);
  const chosen = useBoardSelection(base, docs);
  const { selection, status, screens } = chosen;
  const { board, frames, connected } = screens;
  const { active } = selection;

  const made = useEditsShell({ config, screens, status, selection, ui, trouble });
  const { editing, names } = made;
  const { edits } = editing;
  useShortcuts(run, ui.setSpaceHeld);
  const told = useEditsTold({ made, config, ui, screens, selection, docs });
  const { similar, similarLetGo, owner, snapshots } = told;
  const acting = useBoardActing({ base, chosen, config, editing, docs, ui, say });
  const { actions, menuActions } = acting;

  const asking = useClaudeShell({ config, screens, selection, actions, owner, ui, activityView });
  const { claude, panels, components } = asking;
  const { direct, verifying } = useEditsInSource({ config, editing, screens, claude, actions, say });
  const talk = useCommentsShell({
    screens,
    selection,
    camera,
    snapshots,
    comments,
    ui,
    panels,
    claude,
    agents,
    verifying,
  });
  const { commentFlow } = talk;
  const counting = similar.version + components.instances.version;
  const undo = useBoardUndo({ base, chosen, actions, editing, docs, claude, ui, config, talk, counting, say });

  const onProposed = useBoardProposals({ frames, names, active, inspectors, boards, edits, actions, tell: say });
  const { pointing, onDescribed: onPointed } = usePointing(inspectors, connected);
  const forComponents = useClaudeOnComponents({ config, asking, screens, chosen, boards, undo, editing, told, say });
  const { onLineDescribed } = useClaudeCommands({ boards, camera, selection, screens, history: undo.history, run, ui });
  const view = useBoardViewShell({
    base,
    chosen,
    undo,
    ui,
    uiHiddenNow,
    docs,
    names,
    talk,
    asking,
    pointing,
    menuActions,
    target,
    theme: told.theme,
    trouble,
  });

  const now = shellEvents(
    {
      ...base.hears,
      ...chosen.hears,
      ...made.hears,
      ...told.hears,
      ...talk.hears,
      ...undo.hears,
      ...view.hears,
      pickedInPage: panels.pickedInPage,
      seePages: (links) => setSeenPages((seen) => mergePages(seen, links)),
      setPointerOver: ui.setPointerOver,
      setSpaceHeld: ui.setSpaceHeld,
      onDescribed: (msg, frameId) => {
        commentFlow.onDescribed(msg, frameId);
        onProposed(msg);
        onPointed(msg);
        onLineDescribed(msg);
        direct.onDescribed(msg);
      },
      say,
      interacting: ui.tool === 'interact',
    } satisfies ShellHears,
    {
      ...base.does,
      ...chosen.does,
      ...acting.does,
      ...talk.does,
      ...undo.does,
      ...view.does,
      help: ui.help,
      setHelp: ui.setHelp,
      openDoc: (id) => ui.setOpenDoc({ id, edit: false }),
      tool: ui.tool,
      setTool: ui.setTool,
      say,
      showThreads: panels.commentToolOn,
      toggleUi: ui.toggleUi,
    },
  );
  useLayoutEffect(() => {
    events.current = now;
  });

  const { reach, make, ...picking } = forComponents;
  const askingAbout = board && askTarget(selection.selection, board);
  return {
    ready: readyOf(board, base.drawn, active, config.origins),
    tidying: boards.tidying,
    seenPages,
    help: ui.help,
    closeHelp: () => ui.setHelp(false),
    domains: {
      config: configDomain(config, blocked, editing.probeNotes),
      view: viewDomain({ ...view.view, run: now.run }),
      board: boardDomain({ ...view.board, snapshotBack: now.snapshotBack }),
      selection: selectionDomain(selection, ui, inspectors, similar, similarLetGo, owner, components.show, reach, make),
      components,
      outline: view.outline,
      step: view.step,
      edits: editsDomain(editing, ui, direct, undo.history),
      comments: commentsDomain(comments, commentFlow, { me, names: mentionable(comments.threads, me) }),
      claude: claudeDomain(claude, ui, { ...agents, ...picking, target: askingAbout }),
    },
  };
}
