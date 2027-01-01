import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { ActionContext } from './canvasActions.ts';
import type { MessageContext } from './inspectorMessages.ts';
import type { Screens } from './useBoardShell.ts';
import type { CameraApi } from './useCamera.ts';
import type { ClaudeRunsApi } from './useClaude.ts';
import { useCommentFlow } from './useCommentFlow.ts';
import { type CommentsApi, useComments } from './useComments.ts';
import { useDocs } from './useDocs.ts';
import type { PanelsApi } from './usePanels.ts';
import type { SelectionApi } from './useSelection.ts';
import type { useSnapshotReading } from './useSnapshotReading.ts';
import type { UiApi } from './useUiState.ts';
import { useWorkedOn, useWorking } from './useWorking.ts';

/** The project's threads and documents, as the server has them. */
export function useThreadsAndDocs(projectKey: string | null) {
  const comments = useComments();
  const docs = useDocs(projectKey);
  return { comments, docs };
}

interface Options {
  screens: Screens;
  selection: Pick<SelectionApi, 'active'>;
  camera: Pick<CameraApi, 'animateTo' | 'fitting' | 'getView'>;
  /** The screens whose last-seen snapshot can be read. */
  snapshots: ReturnType<typeof useSnapshotReading>;
  comments: Pick<CommentsApi, 'create' | 'describeAgain' | 'move' | 'threads'>;
  ui: Pick<UiApi, 'tool' | 'setTool'>;
  panels: Pick<PanelsApi, 'showRight' | 'commentToolOn' | 'commented' | 'commentToolOff'>;
  claude: { runs: Pick<ClaudeRunsApi, 'turns'> };
  /** What each agent says it's doing. */
  agents: { status: AgentStatus | null; sayings: AgentSaying[] };
  /** Screens an applied edit is being checked in. */
  verifying: Set<string>;
}

/** Comments on the board, and everything followed in the pages with their pins: lines' ends and what Claude is on. */
export function useCommentsShell(options: Options) {
  const { selection, camera, snapshots, comments, ui, panels, claude, agents, verifying } = options;
  const { board, frames, sizes, inspectors, connected } = options.screens;
  // What Claude is working on is followed with the comment pins, so the flow comes after the run it follows.
  const agentMarks = useWorkedOn(claude.runs.turns, agents.status, agents.sayings, frames);
  const commentFlow = useCommentFlow({
    frames: board?.frames,
    docs: board?.docs,
    connectors: board?.connectors,
    sizes,
    connected: snapshots.pinnable,
    reading: snapshots.reading,
    activeFrame: selection.active,
    comments,
    camera,
    inspectors,
    agentMarks,
    tool: ui.tool,
    setTool: ui.setTool,
    panels,
  });
  const working = useWorking({
    worked: agentMarks,
    rects: commentFlow.pinRects,
    frames,
    connected,
    inspectors,
    verifying,
  });
  return {
    commentFlow,
    working,
    hears: { commentFlow, working } satisfies Partial<MessageContext>,
    does: { commentFlow } satisfies Partial<ActionContext>,
  };
}
