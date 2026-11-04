import { useMemo } from 'react';
import type { ProjectInfo } from '../shared/project.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { type Board, deviceOf, type FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { Scope } from './edits.ts';
import { scaleFor } from './scale.ts';
import type { CssScale } from './scaleCore.ts';
import { type EditSendingApi, useEditSending } from './useEditSending.ts';
import { type EditsApi, useEdits } from './useEdits.ts';
import type { FrameStatusApi } from './useFrameStatus.ts';
import type { SelectionApi } from './useSelection.ts';
import { type SentEditsApi, useSentEdits } from './useSentEdits.ts';
import { useVerification } from './useVerification.ts';
import type { Device } from './viewport.ts';

type Measured = Extract<InspectorMessage, { type: 'measured' }>;

interface Options {
  board: Board | null;
  frames: FrameModel[];
  inspectors: Inspectors;
  project: ProjectInfo;
  target: string | null;
  status: Pick<FrameStatusApi, 'connected' | 'detached'>;
  selection: Pick<SelectionApi, 'active' | 'selFrame'>;
  /** Edits are limited to the device of the screen being edited. */
  scoped: boolean;
}

export interface EditingApi {
  scale: CssScale;
  sentEdits: SentEditsApi;
  edits: EditsApi;
  sending: EditSendingApi;
  onMeasured: (msg: Measured) => void;
  /** What edits are limited to, when they are. */
  scope: Scope | null;
  scopeDevice: Device | null;
}

/** Edits from making them to checking they landed: the local ones, those sent to Claude, and the scale they snap to. */
export function useEditing({
  board,
  frames,
  inspectors,
  project,
  target,
  status,
  selection,
  scoped,
}: Options): EditingApi {
  // Steps and payload values follow the detected CSS framework's scale.
  const scale = useMemo(() => scaleFor(project), [project]);
  const sentEdits = useSentEdits();
  const edits = useEdits(board, inspectors, scale, project.framework, target);
  const sending = useEditSending({
    frames,
    edits,
    sentEdits,
    connected: status.connected,
    detached: status.detached,
  });
  const onMeasured = useVerification({
    edits: edits.edits,
    sent: sentEdits.sent,
    frames,
    connected: status.connected,
    inspectors,
    setStatus: sentEdits.setStatus,
    clearPreview: edits.clearPreview,
    restorePreview: edits.restorePreview,
  });
  const scopeFrame = selection.selFrame ?? selection.active;
  const scopeDevice = scopeFrame ? deviceOf(scopeFrame) : null;
  const scope: Scope | null = scoped && scopeDevice ? { breakpoint: scopeDevice.name, media: scopeDevice.media } : null;
  return { scale, sentEdits, edits, sending, onMeasured, scope, scopeDevice };
}
