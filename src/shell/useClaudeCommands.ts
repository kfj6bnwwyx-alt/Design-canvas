import type { Action } from '../shared/input.ts';
import type { Inspectors } from './bridge.ts';
import type { BoardApi } from './useBoard.ts';
import type { CameraApi } from './useCamera.ts';
import { useHeadingCommands } from './useHeadingCommands.ts';
import { useLineCommands } from './useLineCommands.ts';
import { useNoteCommands } from './useNoteCommands.ts';
import { useScreenCommands } from './useScreenCommands.ts';
import type { SelectionApi } from './useSelection.ts';
import { useSnapshotRequests } from './useSnapshotRequests.ts';

interface Options {
  boards: Pick<
    BoardApi,
    | 'addConnector'
    | 'addHeadingNear'
    | 'addNoteNear'
    | 'arrange'
    | 'board'
    | 'removeFrames'
    | 'removeItem'
    | 'sizes'
    | 'updateConnector'
    | 'updateNote'
  >;
  camera: Pick<CameraApi, 'worldCenter' | 'safeView'>;
  selection: Pick<SelectionApi, 'selection' | 'setSelection'>;
  inspectors: Inspectors;
  /** Which screens' inspectors answer. */
  connected: Record<string, boolean>;
  /** So that what Claude does is a step of its own to undo. */
  checkpoint: () => void;
  run: (action: Action) => void;
  hideUi: () => void;
}

/**
 * What Claude puts on the board and asks of it: lines, notes, headings, where screens are, and fresh snapshots. The
 * variants and edits it proposes are heard before these (`useBoardProposals`, in `useShell.ts`). Gives back what takes
 * a screen's answer about the element a line ends on.
 */
export function useClaudeCommands(options: Options) {
  const { boards, camera, selection, inspectors, connected, checkpoint, run, hideUi } = options;
  const onLineDescribed = useLineCommands({ boards, inspectors, checkpoint });
  useSnapshotRequests({ boards, connected });
  useNoteCommands({ boards, view: () => ({ center: camera.worldCenter(), view: camera.safeView() }), checkpoint });
  useHeadingCommands({ boards, view: () => ({ center: camera.worldCenter() }), checkpoint });
  useScreenCommands({ boards, selection, checkpoint, run, hideUi });
  return { onLineDescribed };
}
