import { useMemo } from 'react';
import type { InspectMode } from '../shared/protocol.ts';
import { verifyingScreens } from './busyScreens.ts';
import type { MessageContext } from './inspectorMessages.ts';
import { nameIndex } from './names.ts';
import { ownerSubject } from './ownerAsk.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import { useBoardReports } from './useBoardReports.ts';
import type { Screens } from './useBoardShell.ts';
import type { ShellConfig } from './useCanvasConfig.ts';
import type { ClaudeRunsApi } from './useClaude.ts';
import { useCodeChanges } from './useCodeChanges.ts';
import { useDeviceWindows } from './useDeviceWindows.ts';
import { useDirectSwaps } from './useDirectSwaps.ts';
import type { DocsApi } from './useDocs.ts';
import { useDraftChanges } from './useDraftChanges.ts';
import { type EditingApi, useEditing } from './useEditing.ts';
import type { FrameStatusApi } from './useFrameStatus.ts';
import { useInspectorSettings } from './useInspectorSettings.ts';
import { tellInstances } from './useInstances.ts';
import { useOwner } from './useOwner.ts';
import { useRefreshOnTheme } from './useRefreshOnTheme.ts';
import { useScreenFocus } from './useScreenFocus.ts';
import type { SelectionApi } from './useSelection.ts';
import { useSimilar } from './useSimilar.ts';
import { useSimilarLetGo } from './useSimilarLetGo.ts';
import { useSnapshotReading } from './useSnapshotReading.ts';
import type { Trouble } from './useTrouble.ts';
import type { UiApi } from './useUiState.ts';
import { plan } from './verify.ts';

const NO_TOKEN_FILES: Record<string, string[]> = {};

interface EditsOptions {
  config: Pick<ShellConfig, 'project' | 'target' | 'context' | 'deployed'>;
  screens: Screens;
  status: Pick<FrameStatusApi, 'connected' | 'detached' | 'titles'>;
  selection: Pick<SelectionApi, 'active' | 'selFrame' | 'elementSel'>;
  ui: Pick<UiApi, 'scoped'>;
  trouble: Pick<Trouble, 'say' | 'unsay'>;
}

/** The edits and design tokens, and the name everything edited goes by. */
export function useEditsShell(options: EditsOptions) {
  const { config, status, selection, ui, trouble } = options;
  const { board, frames, inspectors } = options.screens;
  const editing = useEditing({
    board,
    frames,
    inspectors,
    project: config.project,
    target: config.target,
    status,
    selection,
    scoped: ui.scoped,
    tokenFiles: config.context?.tokenFiles ?? NO_TOKEN_FILES,
    context: config.context,
    deployed: config.deployed,
    trouble,
  });
  const { edits } = editing.edits;
  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(frames, status.titles, selection.elementSel, edits, editing.pages),
    [frames, status.titles, selection.elementSel, edits, editing.pages],
  );
  return {
    editing,
    names,
    hears: {
      edits: editing.edits,
      inSource: editing.sending.inSource,
      onMeasured: editing.onMeasured,
      onTokensRead: editing.onTokensRead,
      onRootChanged: editing.tokens.rootChanged,
    } satisfies Partial<MessageContext>,
  };
}

type EditsShell = ReturnType<typeof useEditsShell>;

interface ToldOptions {
  /** What `useEditsShell` gave. */
  made: Pick<EditsShell, 'editing' | 'names'>;
  config: Pick<ShellConfig, 'context' | 'componentsOn' | 'canMarkSource'>;
  ui: Pick<UiApi, 'tool' | 'themeChoice' | 'allMotion'>;
  screens: Screens;
  selection: Pick<SelectionApi, 'selection' | 'elementSel' | 'elementGone'>;
  docs: Pick<DocsApi, 'bySlug'>;
}

/**
 * What the screens and the server are told of what's being edited: names, the mode and theme, which screen is chosen,
 * and what to look for that is like the selected element. After the shortcuts, which are heard before it.
 */
export function useEditsTold(options: ToldOptions) {
  const { made, config, ui, selection, docs } = options;
  const { board, frames, sizes, inspectors, connected } = options.screens;
  const { editing, names } = made;
  const { elementSel } = selection;
  const theme = config.context?.theme && config.context.theme.kind !== 'media' ? config.context.theme : null;
  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = ui.tool === 'interact' ? 'interact' : ui.tool === 'comment' ? 'comment' : 'inspect';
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
  const snapshots = useSnapshotReading(connected, selection);
  const onCandidates: MessageContext['onCandidates'] = (msg) => {
    editing.reanchor.onCandidates(msg);
    similarLetGo.onCandidates(msg);
  };
  return {
    theme,
    similar,
    similarLetGo,
    owner,
    snapshots,
    hears: { mode, sendSettings, onCandidates } satisfies Partial<MessageContext>,
  };
}

interface InSourceOptions {
  config: Pick<ShellConfig, 'direct' | 'projectKey' | 'deployed'>;
  editing: Pick<EditingApi, 'edits' | 'sentEdits' | 'sending' | 'pages'>;
  screens: Screens;
  claude: { runs: Pick<ClaudeRunsApi, 'working'> };
  actions: Pick<BoardActionsApi, 'reloadPage'>;
  say: (text: string) => void;
}

/** The edits as they reach the source: the swaps the canvas writes, files changing, and the screens they're checked in. */
export function useEditsInSource(options: InSourceOptions) {
  const { config, editing, claude, actions, say } = options;
  const { frames, connected, inspectors } = options.screens;
  const { pages } = editing;
  const { edits } = editing.edits;
  const { sent } = editing.sentEdits;
  const direct = useDirectSwaps({
    allowed: config.direct,
    project: config.projectKey,
    edits,
    sent,
    held: editing.sending.held,
    frames,
    connected,
    inspectors,
    working: claude.runs.working,
    say,
  });
  useDraftChanges(actions.reloadPage);
  useCodeChanges();
  const verifying = useMemo(
    // On a deployed site an applied edit waits for a deploy, for days perhaps: its screens aren't in use meanwhile.
    () =>
      verifyingScreens(config.deployed ? [] : edits, sent, frames, connected, (t, shown, on) =>
        plan(t, shown, on, undefined, pages),
      ),
    [config.deployed, edits, sent, frames, connected, pages],
  );
  return { direct, verifying };
}
