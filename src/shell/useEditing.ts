import { useEffect, useMemo, useRef } from 'react';
import { shownByPreview } from '../model/addedCheck.ts';
import { type Board, deviceOf, type FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import { isInSource, isOpen, isVerified, sendState } from '../model/editSending.ts';
import type { Scope, TrackedEdit } from '../model/edits.ts';
import { type Said, saidOutcome } from '../model/goneSay.ts';
import { noteVerified, type SourceLedger } from '../model/sourceLedger.ts';
import { themesEdited, tokenEdits } from '../model/tokenEdits.ts';
import { addedWaitsForAScreen, NO_SCREEN_LOADED, NO_SCREEN_TO_CHECK, noScreenCanCheck } from '../model/tokenVerify.ts';
import type { Device } from '../model/viewport.ts';
import type { FileValue, ProjectContext } from '../shared/context.ts';
import { generatedWarning } from '../shared/looksGenerated.ts';
import type { ProjectInfo } from '../shared/project.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { codeChanges } from './codeChanges.ts';
import { departures } from './departures.ts';
import { WAITS_FOR_DEPLOY } from './deployWait.ts';
import { putBackIfWritten } from './directApi.ts';
import { pageLoads } from './pageLoads.ts';
import { placedInstances } from './placedInstances.ts';
import { reachNotes } from './reachRow.ts';
import { madeOn, notOnSiblings, type RouteNotes } from './routeSay.ts';
import { scaleFor } from './scale.ts';
import type { CssScale } from './scaleCore.ts';
import { screenUse } from './screenUse.ts';
import { siblingLines } from './siblingChecks.ts';
import { styleChanges } from './styleChanges.ts';
import { useClassProbes } from './useClassProbes.ts';
import { type EditSendingApi, useEditSending } from './useEditSending.ts';
import { type EditsApi, useEdits } from './useEdits.ts';
import type { FrameStatusApi } from './useFrameStatus.ts';
import { type ReanchorApi, useReanchor } from './useReanchor.ts';
import { useRouteReach } from './useRouteReach.ts';
import { type RoutesApi, useRoutes } from './useRoutes.ts';
import type { SelectionApi } from './useSelection.ts';
import { type SentEditsApi, useSentEdits } from './useSentEdits.ts';
import { type TakenBackApi, useTakenBack } from './useTakenBack.ts';
import { type TokenReadsApi, useTokenReads } from './useTokenReads.ts';
import { type TokensApi, useTokens } from './useTokens.ts';
import type { Trouble } from './useTrouble.ts';
import { useUnshownTokens } from './useUnshownTokens.ts';
import { useVerification } from './useVerification.ts';
import { NO_SCREEN_SHOWS_BASE, shadowedBy, unshowable } from './variantOverride.ts';
import { showingFrames, siblingsShowing } from './verify.ts';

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
  /** What the project's files say, for warning of an edit a build would overwrite. */
  context: ProjectContext | null;
  /** The screens show a deployed site. */
  deployed: boolean;
  /** Says over the board what couldn't be done. */
  trouble: Pick<Trouble, 'say' | 'unsay'>;
}

export interface EditingApi {
  scale: CssScale;
  sentEdits: SentEditsApi;
  edits: EditsApi;
  sending: EditSendingApi;
  /** Edits whose element can't be found: picking the one they mean. */
  reanchor: ReanchorApi;
  /** Sent edits that undo took back, or couldn't. */
  takenBack: TakenBackApi;
  /** What the source was seen to hold as edits verified. */
  ledger: SourceLedger;
  onMeasured: (msg: Measured) => void;
  /** What the project's files set where the page has no custom property: to be read only. */
  fileValues: FileValue[];
  /** The design tokens of the page, and changing them. */
  tokens: TokensApi;
  /** Hand on a screen's reply to a read of its tokens. */
  onTokensRead: TokenReadsApi['answered'];
  /** What the screens' pages said of their tokens, for one that leaves the board. */
  tokenReads: Pick<TokenReadsApi, 'forget'>;
  /** Why an applied edit waits to be checked, in words for its row; null when nothing holds the check up. */
  uncheckable: (t: TrackedEdit) => string | null;
  /** Whether an applied edit waits because its element is gone, so the person is asked. */
  gone: (t: TrackedEdit) => boolean;
  /** The person's answer to that. */
  say: (t: TrackedEdit, said: Said) => void;
  /** What a row says where the files its edit goes into look generated. */
  generated: (t: TrackedEdit) => string | null;
  /** Which addresses are one page for edits: those of a param route the project's code names. */
  pages: EditPages;
  /** Say what's so of a route: kept apart, shared again, or one where the code couldn't be read to say. */
  changeRoute: RoutesApi['change'];
  /** What a row says of its element's param route; null when it's on none. */
  routeNotes: (t: TrackedEdit) => RouteNotes | null;
  /** What a row says of how far its edit to a component goes. */
  reachNotes: (t: TrackedEdit) => string[];
  /** What was read from the live page of what the source couldn't give, in words for the detection note. */
  probeNotes: string[];
  /** What edits are limited to, when they are. */
  scope: Scope | null;
  scopeDevice: Device | null;
}

const NO_VALUES: FileValue[] = [];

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
  context,
  deployed,
  trouble,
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
  const { pages, change: changeRoute } = useRoutes(trouble);
  // Asked only as a screen loads or an effect runs, by when the reads below exist.
  const declared = (name: string) => frames.some((f) => reads.has(f, name));
  const standing = {
    verified: (t: TrackedEdit) => isVerified(t, sentEdits.sent),
    inSource: (t: TrackedEdit) => isInSource(t, sentEdits.sent),
    isOpen: (t: TrackedEdit) => isOpen(t, sentEdits.sent),
    unshown: (t: TrackedEdit) => shownByPreview(t, sentEdits.sent[t.edit.id], declared),
    isSent: (id: string) => id in sentEdits.sent,
  };
  const edits = useEdits(board, inspectors, scale, project.framework, target, standing, pages);
  // What each edit leaves in the source as it verifies, for undo to go from (undoRebase.ts).
  const ledger = useRef<SourceLedger>(new Map());
  useEffect(
    () => noteVerified(ledger.current, edits.edits, (t) => isVerified(t, sentEdits.sent)),
    [edits.edits, sentEdits.sent],
  );
  const reach = useRouteReach(inspectors, frames, status.connected, pages);
  const sending = useEditSending({
    frames,
    edits,
    sentEdits,
    connected: status.connected,
    detached: status.detached,
    pages,
    told: reach.told,
  });
  const reanchor = useReanchor(inspectors, frames, status.detached, edits, pages);
  const takenBack = useTakenBack(edits.edits, sentEdits);
  const reads = useTokenReads(inspectors, frames, themesEdited(edits.edits));
  const shadowed = useMemo(() => shadowedBy(scale), [scale]);
  /** A failed edit that the canvas wrote itself is put back in the source, whoever found that it failed. */
  const setStatus: SentEditsApi['setStatus'] = async (id, status, ...why) => {
    const written = sentEdits.sent[id];
    const taken = await sentEdits.setStatus(id, status, ...why);
    if (taken && status === 'failed') await putBackIfWritten(written);
    return taken;
  };
  useUnshownTokens(edits, sentEdits.sent, declared, reads.learned);
  const verification = useVerification({
    shadowed,
    routes: pages,
    stateVariant: scale.stateVariant,
    deployed,
    edits: edits.edits,
    sent: sentEdits.sent,
    frames,
    connected: status.connected,
    inspectors,
    setStatus,
    clearPreview: edits.clearPreview,
    restorePreview: edits.restorePreview,
    readTokens: reads.read,
    declares: reads.has,
    learned: reads.learned,
    pages: {
      loads: pageLoads.count,
      styles: styleChanges.count,
      tookUpdate: (frameId, since) => codeChanges.tookUpdate(styleChanges.scriptAt(frameId), since),
      refresh: (frameIds) =>
        styleChanges.refresh(frameIds, (frameId, requestId) =>
          inspectors.send(frameId, { type: 'check-styles', requestId }),
        ),
      leftWith: (frameId, elementId, since) => {
        const at = departures.lastWith(frameId, elementId);
        return at !== null && codeChanges.changedBetween(since, at);
      },
      inUse: screenUse.isIn,
      reload: (frameId) => inspectors.send(frameId, { type: 'reload' }),
    },
  });
  const tokens = useTokens({
    deployed,
    tailwind: project.tailwind?.version,
    sass: !!context?.fileValues?.some((v) => v.from === 'sass'),
    frames,
    connected: status.connected,
    edits: edits.edits,
    declaredIn: tokenFiles,
    read: reads.read,
    declaredOn: (frameId, name) => {
      const frame = frames.find((f) => f.id === frameId);
      return !frame || reads.declaredOn(frame, name);
    },
    omitted: reads.omitted,
    unreadable: reads.unreadable,
    parts: reads.parts,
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
  const uncheckable = (t: TrackedEdit): string | null => {
    const state = sendState(t, sentEdits.sent[t.edit.id]);
    if (state !== 'applied') return null;
    if (noScreenCanCheck(t, state, frames, status.connected, reads.has, reads.reported, deployed))
      return NO_SCREEN_TO_CHECK;
    if (addedWaitsForAScreen(t, state, frames, status.connected)) return NO_SCREEN_LOADED;
    const showing = [
      ...showingFrames(t, frames, status.connected),
      ...siblingsShowing(t, frames, status.connected, pages),
    ];
    if (unshowable(t, showing, shadowed)) return NO_SCREEN_SHOWS_BASE;
    const held = verification.heldReason(t.edit.id);
    if (held) return held;
    return deployed ? WAITS_FOR_DEPLOY : null;
  };
  const gone = (t: TrackedEdit) =>
    sendState(t, sentEdits.sent[t.edit.id]) === 'applied' && verification.elementGone(t.edit.id);
  const say = (t: TrackedEdit, said: Said) => {
    const { status, reason } = saidOutcome(said);
    if (status === 'failed') edits.restorePreview(t);
    void setStatus(t.edit.id, status, reason, true);
  };
  const routeNotes = (t: TrackedEdit): RouteNotes | null => {
    const made = madeOn(t, pages);
    if (made === null) return null;
    // What the check saw, for one that was applied; before that, what the screens it previews in say.
    const seen = verification.siblings(t.edit.id);
    if (seen) return { made, others: siblingLines(seen) };
    const without = notOnSiblings(t, frames, pages, status);
    return { made, others: without ? [without] : [] };
  };
  return {
    pages,
    changeRoute,
    routeNotes,
    gone,
    say,
    scale,
    sentEdits,
    edits,
    sending,
    reanchor,
    takenBack,
    ledger: ledger.current,
    // Each goes on with the answers to its own questions.
    onMeasured: (msg) => {
      verification.answered(msg);
      reach.answered(msg);
    },
    fileValues: context?.fileValues ?? NO_VALUES,
    tokens,
    onTokensRead: reads.answered,
    tokenReads: reads,
    uncheckable,
    reachNotes: (t) =>
      reachNotes(t, edits.edits, (e) => isInSource(e, sentEdits.sent), placedInstances.isCapped(t, frames)),
    generated: (t: TrackedEdit) => generatedWarning(t.edit, context),
    probeNotes: probes.notes,
    scope,
    scopeDevice,
  };
}
