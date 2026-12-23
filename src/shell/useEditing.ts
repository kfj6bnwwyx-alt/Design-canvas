import { useEffect, useMemo, useRef } from 'react';
import type { ProjectInfo } from '../shared/project.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { type Board, deviceOf, type FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { isInSource, isVerified, sendState } from './editSending.ts';
import type { Scope, TrackedEdit } from './edits.ts';
import { pageLoads } from './pageLoads.ts';
import { scaleFor } from './scale.ts';
import type { CssScale } from './scaleCore.ts';
import { screenUse } from './screenUse.ts';
import { noteVerified, type SourceLedger } from './sourceLedger.ts';
import { styleChanges } from './styleChanges.ts';
import { themesEdited, tokenEdits } from './tokenEdits.ts';
import { noScreenCanCheck } from './tokenVerify.ts';
import { useClassProbes } from './useClassProbes.ts';
import { type EditSendingApi, useEditSending } from './useEditSending.ts';
import { type EditsApi, useEdits } from './useEdits.ts';
import type { FrameStatusApi } from './useFrameStatus.ts';
import type { SelectionApi } from './useSelection.ts';
import { type SentEditsApi, useSentEdits } from './useSentEdits.ts';
import { type TokenReadsApi, useTokenReads } from './useTokenReads.ts';
import { type TokensApi, useTokens } from './useTokens.ts';
import { useVerification } from './useVerification.ts';
import { shadowedBy, unshowable } from './variantOverride.ts';
import { showingFrames } from './verify.ts';
import type { Device } from './viewport.ts';

type Measured = Extract<InspectorMessage, { type: 'measured' }>;

interface Options {
  board: Board | null;
  frames: FrameModel[];
  inspectors: Inspectors;
  project: ProjectInfo;
  target: string | null;
  status: Pick<FrameStatusApi, 'connected' | 'detached'>;
  selection: Pick<SelectionApi, 'active' | 'selFrame' | 'elementSel'>;
  /** Edits are limited to the device of the screen being edited. */
  scoped: boolean;
  /** Where each design token is declared in the project, for the edit that changes it. */
  tokenFiles: Record<string, string[]>;
}

export interface EditingApi {
  scale: CssScale;
  sentEdits: SentEditsApi;
  edits: EditsApi;
  sending: EditSendingApi;
  /** What the source was seen to hold as edits verified. */
  ledger: SourceLedger;
  onMeasured: (msg: Measured) => void;
  /** The design tokens of the page, and changing them. */
  tokens: TokensApi;
  /** Hand on a screen's reply to a read of its tokens. */
  onTokensRead: TokenReadsApi['answered'];
  /** A token edit that was applied and waits to be checked, with no screen that could check it. */
  uncheckable: (t: TrackedEdit) => boolean;
  /** What was read from the live page of what the source couldn't give, in words for the detection note. */
  probeNotes: string[];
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
  tokenFiles,
}: Options): EditingApi {
  // Steps and payload values follow the detected CSS framework's scale.
  const probes = useClassProbes({
    project,
    key: target ?? '',
    frames,
    connected: status.connected,
    inspectors,
    selected:
      selection.elementSel && !selection.elementSel.snapshot
        ? { frameId: selection.elementSel.frameId, classes: selection.elementSel.el.classes }
        : null,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` stands for what the page said
  const scale = useMemo(() => scaleFor(project, probes), [project, probes.version]);
  const sentEdits = useSentEdits();
  const edits = useEdits(board, inspectors, scale, project.framework, target, {
    verified: (t) => isVerified(t, sentEdits.sent),
    inSource: (t) => isInSource(t, sentEdits.sent),
    isSent: (id) => id in sentEdits.sent,
  });
  // What each edit leaves in the source as it verifies, for undo to go from (undoRebase.ts).
  const ledger = useRef<SourceLedger>(new Map());
  useEffect(
    () => noteVerified(ledger.current, edits.edits, (t) => isVerified(t, sentEdits.sent)),
    [edits.edits, sentEdits.sent],
  );
  const sending = useEditSending({
    frames,
    edits,
    sentEdits,
    connected: status.connected,
    detached: status.detached,
  });
  const reads = useTokenReads(inspectors, frames, themesEdited(edits.edits));
  const shadowed = useMemo(() => shadowedBy(scale), [scale]);
  const onMeasured = useVerification({
    shadowed,
    edits: edits.edits,
    sent: sentEdits.sent,
    frames,
    connected: status.connected,
    inspectors,
    setStatus: sentEdits.setStatus,
    clearPreview: edits.clearPreview,
    restorePreview: edits.restorePreview,
    readTokens: reads.read,
    declares: reads.has,
    learned: reads.learned,
    pages: {
      loads: pageLoads.count,
      styles: styleChanges.count,
      refresh: (frameIds) =>
        styleChanges.refresh(frameIds, (frameId, requestId) =>
          inspectors.send(frameId, { type: 'check-styles', requestId }),
        ),
      inUse: screenUse.isIn,
      reload: (frameId) => inspectors.send(frameId, { type: 'reload' }),
    },
  });
  const tokens = useTokens({
    frames,
    connected: status.connected,
    edits: edits.edits,
    declaredIn: tokenFiles,
    read: reads.read,
    omitted: reads.omitted,
    change: edits.setToken,
    discard: sending.resetElement,
    verified: new Set(
      tokenEdits(edits.edits)
        .filter((t) => isVerified(t, sentEdits.sent))
        .map((t) => t.elementId),
    ),
    followRoot: (frameId, on) => inspectors.send(frameId, { type: 'follow-root', on }),
    stateKey: tokenEdits(edits.edits)
      .map((t) => `${t.edit.id}:${sendState(t, sentEdits.sent[t.edit.id])}`)
      .join(','),
  });
  const scopeFrame = selection.selFrame ?? selection.active;
  const scopeDevice = scopeFrame ? deviceOf(scopeFrame) : null;
  const scope: Scope | null = scoped && scopeDevice ? { breakpoint: scopeDevice.name, media: scopeDevice.media } : null;
  const uncheckable = (t: TrackedEdit) =>
    noScreenCanCheck(t, sendState(t, sentEdits.sent[t.edit.id]), frames, status.connected, reads.has, reads.reported) ||
    (sendState(t, sentEdits.sent[t.edit.id]) === 'applied' &&
      unshowable(t, showingFrames(t, frames, status.connected), shadowed));
  return {
    scale,
    sentEdits,
    edits,
    sending,
    ledger: ledger.current,
    onMeasured,
    tokens,
    onTokensRead: reads.answered,
    uncheckable,
    probeNotes: probes.notes,
    scope,
    scopeDevice,
  };
}
