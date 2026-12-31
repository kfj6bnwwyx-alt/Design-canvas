import { useState, useSyncExternalStore } from 'react';
import { needsSending, toPayload } from '../model/editSending.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { Said } from '../model/goneSay.ts';
import { staleIds } from '../model/staleEdits.ts';
import { type TakenBackNote, takenBackText } from '../model/takenBack.ts';
import type { Edit } from '../shared/edit.ts';
import { type EditHolds, holdOn } from '../shared/editHolds.ts';
import { useAgentName } from './agentName.ts';
import { DirectSwitch } from './DirectNote.tsx';
import type { EditSink } from './delivery.ts';
import { EarlierEdit } from './EarlierEdit.tsx';
import { EditRow } from './EditRow.tsx';
import { CopyIcon, ResetIcon } from './icons.tsx';
import { placedInstances } from './placedInstances.ts';
import type { RouteNotes } from './routeSay.ts';
import type { CssScale } from './scaleCore.ts';
import { sendLabel } from './sendLabel.ts';
import { boardClock } from './slowClock.ts';
import type { DirectSwapsApi } from './useDirectSwaps.ts';
import type { ReanchorApi } from './useReanchor.ts';

interface Props {
  edits: TrackedEdit[];
  selectedId: string | null;
  sink: EditSink;
  /** `Tailwind` or `Bootstrap` for the off-scale warning; empty without a CSS framework. */
  scaleName: string;
  scale?: CssScale;
  /** Edits as the server holds them, by id. */
  sent: Record<string, Edit>;
  /** Who has each waiting edit that's been taken. */
  holds: EditHolds;
  /** Sent edits that undo took back, or couldn't. */
  takenBack: TakenBackNote[];
  /** Having the canvas write an edit that is only class swaps. */
  direct: DirectSwapsApi;
  onSend: () => void;
  /** Send shows above Claude's message box, so the foot leaves it out: one on the screen at a time. */
  sendAbove: boolean;
  /** The last thing sent didn't reach the server. */
  unreachable: boolean;
  onSelect: (t: TrackedEdit) => void;
  onRemove: (t: TrackedEdit) => void;
  onResetAll: () => void;
  /** Take back an edit sent before this page loaded (it has no element on screen to discard). */
  onWithdraw: (id: string) => void;
  /** Send an edit again: it has waited too long for the agent. */
  onResend: (id: string) => void;
  /** A run is going, so what's waiting may still be picked up. */
  working: boolean;
  /** Edits on pages with several versions and none picked yet. */
  held: Set<string>;
  variantName: (group: string) => string | undefined;
  /** Its element can't be found on the screens that show it (changed beyond recognition, or gone). */
  isDetached: (t: TrackedEdit) => boolean;
  reanchor: ReanchorApi;
  /** Why an applied edit waits to be checked, when something holds the check up. */
  uncheckable: (t: TrackedEdit) => string | null;
  /** What a row says of how far its edit to a component goes. */
  reachNotes: (t: TrackedEdit) => string[];
  /** What a row says of its element's param route. */
  routeNotes: (t: TrackedEdit) => RouteNotes | null;
  generated: (t: TrackedEdit) => string | null;
  /** Its element is gone and the person is asked about it. */
  gone: (t: TrackedEdit) => boolean;
  onSay: (t: TrackedEdit, said: Said) => void;
  /** Open the comment thread an edit came from (one Claude suggested there). */
  onOpenThread: (id: string) => void;
}

export function EditsList(props: Props) {
  const {
    edits,
    selectedId,
    scaleName,
    scale,
    sent,
    holds,
    onSelect,
    onRemove,
    onWithdraw,
    onResend,
    held,
    variantName,
    isDetached,
    reanchor,
    uncheckable,
    reachNotes,
    routeNotes,
    generated,
    gone,
    onSay,
    onOpenThread,
    takenBack,
    direct,
  } = props;
  // Edits the server holds from an earlier page load: visible, so they can be withdrawn.
  const earlier = Object.values(sent).filter((e) => !edits.some((t) => t.edit.id === e.id));
  const agent = useAgentName();
  useSyncExternalStore(placedInstances.subscribe, placedInstances.version);
  const now = useSyncExternalStore(boardClock.subscribe, boardClock.now);
  const stale = staleIds(sent, now, props.working, holds);
  const staleProps = { now, onResend, onWithdraw };
  const noteOf = (id: string) => takenBack.find((n) => n.id === id);
  // A note with no row of its own, on the board or among those sent earlier, names its edit.
  const alone = takenBack.filter((n) => !sent[n.id] && !edits.some((t) => t.edit.id === n.id));

  return (
    <section className="edits">
      <EditsHead edits={edits} sink={props.sink} variantName={variantName} onResetAll={props.onResetAll} />
      {edits.length > 0 && (
        <ol className="edit-list">
          {edits.map((t) => (
            <EditRow
              key={t.edit.id}
              tracked={t}
              selected={t.elementId === selectedId}
              sent={sent[t.edit.id]}
              takenBack={noteOf(t.edit.id)}
              hold={holdOn(holds, t.edit.id, now)}
              stale={stale.has(t.edit.id)}
              {...staleProps}
              held={held.has(t.edit.id)}
              variant={t.group ? variantName(t.group) : undefined}
              detached={isDetached(t)}
              reanchor={reanchor}
              uncheckable={uncheckable(t)}
              route={routeNotes(t)}
              reach={reachNotes(t)}
              onSay={gone(t) ? (said) => onSay(t, said) : undefined}
              generated={generated(t)}
              direct={direct.rowOf(t)}
              onApply={direct.apply}
              scaleName={scaleName}
              scale={scale}
              onSelect={onSelect}
              onRemove={onRemove}
              onOpenThread={onOpenThread}
            />
          ))}
        </ol>
      )}
      {alone.map((n) => (
        <p key={n.id} className="edit-taken-back" role="status">
          {takenBackText(n, agent, true)}
        </p>
      ))}
      {earlier.length > 0 && (
        <section className="edits-earlier" aria-label="Sent earlier">
          <h4>Sent earlier</h4>
          <ol className="edit-list">
            {earlier.map((e) => (
              <EarlierEdit
                key={e.id}
                edit={e}
                hold={holdOn(holds, e.id, now)}
                takenBack={noteOf(e.id)}
                stale={stale.has(e.id)}
                {...staleProps}
              />
            ))}
          </ol>
        </section>
      )}
      <EditsFoot
        edits={edits}
        sent={sent}
        held={held}
        onSend={props.onSend}
        sendAbove={props.sendAbove}
        direct={direct}
      />
      {props.unreachable && (
        <p className="edits-error" role="alert">
          Couldn’t reach the canvas server. Is it still running?
        </p>
      )}
    </section>
  );
}

function EditsHead({
  edits,
  sink,
  variantName,
  onResetAll,
}: Pick<Props, 'edits' | 'sink' | 'variantName' | 'onResetAll'>) {
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const copy = async () => {
    // What Send would send: versions that weren't picked aren't part of it.
    const chosen = edits.filter((t) => !t.notChosen);
    const worked = await sink.send(toPayload(chosen, variantName)).then(
      () => true,
      () => false,
    );
    setCopied(worked ? 'done' : 'failed');
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <header className="edits-head">
      <h3>Edits {edits.length > 0 && <span className="count">{edits.length}</span>}</h3>
      <button
        type="button"
        className="icon"
        onClick={onResetAll}
        disabled={!edits.length}
        title="Reset all"
        aria-label="Reset all"
      >
        <ResetIcon />
      </button>
      <button
        type="button"
        className={`icon${copied === 'done' ? ' done' : ''}`}
        onClick={copy}
        disabled={!edits.length}
        title={copied === 'done' ? 'Copied' : copied === 'failed' ? "Couldn't copy" : sink.label}
        aria-label={sink.label}
      >
        <CopyIcon />
      </button>
    </header>
  );
}

function EditsFoot({
  edits,
  sent,
  held,
  onSend,
  sendAbove,
  direct,
}: Pick<Props, 'edits' | 'sent' | 'held' | 'onSend' | 'sendAbove' | 'direct'>) {
  const agent = useAgentName();
  const toSend = needsSending(edits, sent, held).length;
  const button = !(sendAbove && toSend);
  if (!edits.length || (!button && !direct.allowed)) return null;
  return (
    <footer className="edits-foot">
      {button && (
        <button type="button" className="primary" onClick={onSend} disabled={!toSend}>
          {sendLabel(edits, sent, held, agent)}
        </button>
      )}
      {direct.allowed && <DirectSwitch on={direct.on} onToggle={direct.toggle} />}
    </footer>
  );
}
