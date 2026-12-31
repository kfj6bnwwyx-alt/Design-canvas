import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import { isInSource, needsSending, toPayload } from '../model/editSending.ts';
import { isTokenTracked, onPage, type TrackedEdit } from '../model/edits.ts';
import { chooseVersion, undecided } from '../model/editVersions.ts';
import { rejectedFor, withRejected } from '../model/rejectedVersions.ts';
import { resendPayload } from '../model/staleEdits.ts';
import type { Edit } from '../shared/edit.ts';
import { samePage } from '../shared/paths.ts';
import { similarReaches, withReach } from './similarReaches.ts';
import type { EditsApi } from './useEdits.ts';
import { useLatest } from './useLatest.ts';
import type { RouteReachApi } from './useRouteReach.ts';
import type { SentEditsApi } from './useSentEdits.ts';

interface Options {
  frames: FrameModel[];
  edits: Pick<EditsApi, 'choose' | 'edits' | 'leavingWith' | 'removeGroup' | 'reopen' | 'resetAll' | 'resetElement'>;
  sentEdits: Pick<SentEditsApi, 'send' | 'sent' | 'withdraw'>;
  connected: Record<string, boolean>;
  detached: Record<string, Set<string>>;
  /** Which addresses are one page for edits. */
  pages: EditPages;
  /** Puts on what Claude is told of an edit's param route (useRouteReach.ts). */
  told: RouteReachApi['told'];
}

export interface EditSendingApi {
  /** Already in the source, or not chosen: its preview stays off. */
  inSource: (t: TrackedEdit) => boolean;
  /** Pages with several versions and none picked: their edits wait for "Send this version". */
  held: Set<string>;
  resetElement: (elementId: string) => void;
  resetAll: () => void;
  isDetached: (t: TrackedEdit) => boolean;
  variantName: (group: string) => string | undefined;
  send: () => Promise<boolean>;
  /** One edit again, as it is on the board (or as the server holds it, for one from an earlier load). */
  resend: (id: string) => Promise<boolean>;
  versionsOf: (frame: FrameModel) => number;
  /** Send one version of a page (this frame's); the others are marked not chosen. */
  sendVersion: (frameId: string) => Promise<void>;
  /** An option that lost takes its edits with it (and back from Claude, if sent). Picked only while no run goes. */
  discardVariant: (frame: FrameModel) => void;
  /**
   * The same for one deleted: `remove` takes its screen off, once Claude doesn't have its edits any more, and says
   * whether it went. Where they can't be taken back both stay.
   */
  deleteVariant: (frame: FrameModel, remove: () => boolean) => void;
}

/** Edits on their way to Claude: which to send, which versions to choose between, and taking them back. */
export function useEditSending({
  frames,
  edits,
  sentEdits,
  connected,
  detached,
  pages,
  told,
}: Options): EditSendingApi {
  // Applied (being checked) and verified edits are in the source: their previews stay off.
  // Versions not chosen stay off screen too.
  const inSource = (t: TrackedEdit) => !!t.notChosen || isInSource(t, sentEdits.sent);
  // Pages with several versions and none picked: their edits wait for "Send this version".
  const held = undecided(edits.edits, inSource, pages);

  const waits = (id: string) => sentEdits.sent[id]?.status === 'pending';
  /**
   * Discarding an edit Claude already has takes it back, so it isn't applied after all. One that still waits leaves the
   * board only once it has been taken back: where that is refused it will be applied, so it stays to be seen.
   */
  const discard = (ids: string[], drop: () => void) => {
    const gone = ids.filter((id) => sentEdits.sent[id]);
    if (!gone.some(waits)) drop();
    if (!gone.length) return;
    const taken = sentEdits.withdraw(gone);
    if (gone.some(waits)) void taken.then((was) => was && drop());
  };
  const resetElement = (elementId: string) =>
    discard(edits.leavingWith(elementId), () => edits.resetElement(elementId));
  const resetAll = () =>
    discard(
      edits.edits.map((t) => t.edit.id),
      edits.resetAll,
    );

  /** An edit whose element no screen showing it could find again (it changed beyond recognition, or is gone). */
  const isDetached = (t: TrackedEdit) => {
    const page = t.edit.element?.page;
    if (page === undefined) return false;
    const showing = frames.filter(
      (f) => connected[f.id] && (t.group ? f.id === t.group : !f.variant) && samePage(f.path, page),
    );
    return showing.length > 0 && showing.every((f) => detached[f.id]?.has(t.elementId));
  };

  const variantName = (group: string) => {
    const v = frames.find((f) => f.id === group)?.variant;
    return v ? v.name.trim() || 'Variant' : undefined;
  };
  const board = useLatest(edits.edits);
  /** To Claude, with how many elements are like each one edited as it was last counted, and the param route it's on. */
  const sendCounted = (list: Edit[]) => {
    const before = edits.edits;
    const ready = told(
      withReach(list, (at) => similarReaches.of(at, pages)),
      (id) => before.find((t) => t.edit.id === id)?.group ?? '',
    );
    if (Array.isArray(ready)) return sentEdits.send(ready);
    // One discarded while the screens were asked isn't sent after all.
    const gone = (e: Edit) => before.some((t) => t.edit.id === e.id) && !board.current.some((t) => t.edit.id === e.id);
    return ready.then((all) => {
      const still = all.filter((e) => !gone(e));
      return still.length ? sentEdits.send(still) : true;
    });
  };
  const send = () => sendCounted(toPayload(needsSending(edits.edits, sentEdits.sent, held), variantName));

  const resend = (id: string) => sendCounted(resendPayload(id, edits.edits, sentEdits.sent, variantName));

  /** Versions of a frame's page that have edits: the ordinary screens' ('') and each variant's. */
  const versionsOf = (frame: FrameModel) =>
    new Set(edits.edits.filter((t) => onPage(t, frame.path, pages)).map((t) => t.group)).size;

  /**
   * Send one version of a page (this frame's): its edits go to Claude, the
   * others are marked not chosen, and any of theirs already sent are withdrawn.
   */
  const sendVersion = async (frameId: string) => {
    const frame = frames.find((f) => f.id === frameId);
    if (!frame) return;
    const group = frame.variant ? frame.id : '';
    // Withdraw only what Claude hasn't acted on; applied and verified edits are already in the source. First, so that
    // where that is refused nothing is chosen, and nothing said to be turned down that will be applied.
    const dropped = chooseVersion(edits.edits, group, frame.path, inSource, pages)
      .filter((t) => t.notChosen && waits(t.edit.id))
      .map((t) => t.edit.id);
    if (dropped.length && !(await sentEdits.withdraw(dropped))) return;
    const next = edits.choose(group, frame.path, inSource);
    // A token's edit goes with whichever version is sent: it belongs to none of them.
    const chosen = next.filter((t) => isTokenTracked(t) || (t.group === group && onPage(t, frame.path, pages)));
    const toSend = needsSending(chosen, sentEdits.sent);
    // What wasn't chosen goes along as context, marked as turned down.
    const rejected = rejectedFor(next, frame.path, variantName, pages);
    if (toSend.length) await sendCounted(withRejected(toPayload(toSend, variantName), rejected));
  };

  const editsOf = (frame: FrameModel) => edits.edits.filter((t) => t.group === frame.id);
  const dropVariantEdits = (frame: FrameModel) => {
    const mine = editsOf(frame);
    // If this was the chosen version, the others on its page come back into play.
    const wasChosen = mine.length > 0 && mine.every((t) => !t.notChosen);
    if (wasChosen && edits.edits.some((t) => t.notChosen && onPage(t, frame.path, pages))) {
      edits.reopen(frame.path);
    }
    edits.removeGroup(frame.id);
  };
  const discardVariant = (frame: FrameModel) => {
    dropVariantEdits(frame);
    const sent = editsOf(frame).flatMap((t) => (sentEdits.sent[t.edit.id] ? [t.edit.id] : []));
    if (sent.length) sentEdits.withdraw(sent);
  };
  const deleteVariant = (frame: FrameModel, remove: () => boolean) =>
    discard(
      editsOf(frame).map((t) => t.edit.id),
      () => {
        if (remove()) dropVariantEdits(frame);
      },
    );

  return {
    inSource,
    held,
    resetElement,
    resetAll,
    isDetached,
    variantName,
    send,
    resend,
    versionsOf,
    sendVersion,
    discardVariant,
    deleteVariant,
  };
}
