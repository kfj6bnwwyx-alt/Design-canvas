import { useState } from 'react';
import type { Change, Edit } from '../shared/edit.ts';
import type { EditSink } from './delivery.ts';
import { needsSending, type SendState, sendState, type TrackedEdit, toPayload } from './edits.ts';
import { CloseIcon, CopyIcon, ResetIcon } from './icons.tsx';

interface Props {
  edits: TrackedEdit[];
  selectedId: string | null;
  sink: EditSink;
  /** `Tailwind` or `Bootstrap` for the off-scale warning; empty without a CSS framework. */
  scaleName: string;
  /** Edits as the server holds them, by id. */
  sent: Record<string, Edit>;
  onSend: () => Promise<void>;
  onSelect: (t: TrackedEdit) => void;
  onRemove: (t: TrackedEdit) => void;
  onResetAll: () => void;
  /** Take back an edit sent before this page loaded (it has no element on screen to discard). */
  onWithdraw: (id: string) => void;
  /** Edits on pages with several versions and none picked yet. */
  held: Set<string>;
  variantName: (group: string) => string | undefined;
  /** Its element can't be found on the screens that show it (changed beyond recognition, or gone). */
  isDetached: (t: TrackedEdit) => boolean;
  /** Open the comment thread an edit came from (one Claude suggested there). */
  onOpenThread: (id: string) => void;
}

const STATE_LABEL: Record<SendState, string> = {
  unsent: 'Not sent',
  changed: 'Changed since sent',
  pending: 'Waiting for Claude',
  applied: 'Applied, checking…',
  verified: 'Verified',
  failed: 'Failed',
};

// Earlier edits can't be verified here: their previews and elements belong to a page load that's gone.
const EARLIER_LABEL: Record<Edit['status'], string> = {
  pending: 'Waiting for Claude',
  applied: 'Applied, not checked (sent before this page loaded)',
  verified: 'Verified',
  failed: 'Failed',
};

function ChangeRow({ change: c, scaleName }: { change: Change; scaleName: string }) {
  return (
    <li className={c.offScale ? 'is-off-scale' : undefined}>
      <span className="prop" title={c.media}>
        {c.prop}
        {c.breakpoint && <span className="bp">{c.breakpoint}</span>}
      </span>
      <span className="vals">
        <span className="from">{c.from}</span> <span className="to">{c.to}</span>
      </span>
      {c.offScale && (
        <span className="off-scale" title="Sent as an arbitrary value. Step with ↑/↓ to snap onto the scale.">
          Off the {scaleName} scale
        </span>
      )}
    </li>
  );
}

interface EditRowProps {
  tracked: TrackedEdit;
  selected: boolean;
  /** The edit as the server holds it. */
  sent: Edit | undefined;
  held: boolean;
  variant: string | undefined;
  detached: boolean;
  scaleName: string;
  onSelect: (t: TrackedEdit) => void;
  onRemove: (t: TrackedEdit) => void;
  onOpenThread: (id: string) => void;
}

function EditRow({ tracked: t, selected, sent, held, variant, detached, scaleName, ...on }: EditRowProps) {
  const state = sendState(t, sent);
  const label = t.notChosen
    ? 'Not chosen'
    : held && (state === 'unsent' || state === 'changed')
      ? 'Pick a version: select a screen, then Send this version'
      : STATE_LABEL[state];
  // Failed: why. Applied or verified: what Claude says it changed (file:line).
  const reason =
    state === 'failed' ? sent?.reason : state === 'applied' || state === 'verified' ? sent?.note : undefined;
  return (
    <li className={selected ? 'is-selected' : undefined}>
      <div className="edit-head">
        <button type="button" className="edit-target" onClick={() => on.onSelect(t)} title={t.edit.element.selector}>
          {variant && <span className="edit-variant">{variant}</span>}
          <code>{t.edit.element.selector}</code>
        </button>
        <button
          type="button"
          className="icon"
          onClick={() => on.onRemove(t)}
          title="Discard edit"
          aria-label="Discard edit"
        >
          <CloseIcon />
        </button>
      </div>
      <ul className="changes">
        {t.edit.changes.map((c) => (
          <ChangeRow key={c.prop + (c.media ?? '')} change={c} scaleName={scaleName} />
        ))}
      </ul>
      {t.edit.thread && (
        <button
          type="button"
          className="link-btn edit-thread"
          onClick={() => t.edit.thread && on.onOpenThread(t.edit.thread)}
          title="Claude suggested this for a comment. The thread resolves once it's verified."
        >
          From a comment
        </button>
      )}
      {detached && (
        <p className="edit-detached">
          Can’t find this element on {t.edit.element.page}: it changed or is gone. The edit is kept.
        </p>
      )}
      <p className={`edit-state is-${t.notChosen ? 'not-chosen' : state}`} title={reason}>
        {label}
        {reason && <span className="edit-reason">: {reason}</span>}
      </p>
    </li>
  );
}

function EarlierEdit({ edit: e, onWithdraw }: { edit: Edit; onWithdraw: (id: string) => void }) {
  return (
    <li>
      <div className="edit-head">
        <code className="edit-earlier-target" title={e.element.selector}>
          {e.element.selector}
        </code>
        <button
          type="button"
          className="icon"
          onClick={() => onWithdraw(e.id)}
          title="Withdraw: Claude won't apply it"
          aria-label="Withdraw edit"
        >
          <CloseIcon />
        </button>
      </div>
      <p className={`edit-state is-${e.status}`} title={e.reason ?? e.note}>
        {EARLIER_LABEL[e.status]}
      </p>
    </li>
  );
}

export function EditsList(props: Props) {
  const {
    edits,
    selectedId,
    sink,
    scaleName,
    sent,
    onSend,
    onSelect,
    onRemove,
    onResetAll,
    onWithdraw,
    held,
    variantName,
    isDetached,
    onOpenThread,
  } = props;
  // Edits the server holds from an earlier page load: visible, so they can be withdrawn.
  const earlier = Object.values(sent).filter((e) => !edits.some((t) => t.edit.id === e.id));
  const [copied, setCopied] = useState(false);
  const [sendError, setSendError] = useState(false);
  const toSend = needsSending(edits, sent, held).length;

  const copy = async () => {
    await sink.send(toPayload(edits));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const send = () => {
    setSendError(false);
    onSend().catch(() => setSendError(true));
  };

  return (
    <section className="edits">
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
          className={`icon${copied ? ' done' : ''}`}
          onClick={copy}
          disabled={!edits.length}
          title={copied ? 'Copied' : sink.label}
          aria-label={sink.label}
        >
          <CopyIcon />
        </button>
      </header>
      {edits.length > 0 && (
        <ol className="edit-list">
          {edits.map((t) => (
            <EditRow
              key={t.edit.id}
              tracked={t}
              selected={t.elementId === selectedId}
              sent={sent[t.edit.id]}
              held={held.has(t.edit.id)}
              variant={t.group ? variantName(t.group) : undefined}
              detached={isDetached(t)}
              scaleName={scaleName}
              onSelect={onSelect}
              onRemove={onRemove}
              onOpenThread={onOpenThread}
            />
          ))}
        </ol>
      )}
      {earlier.length > 0 && (
        <section className="edits-earlier" aria-label="Sent earlier">
          <h4>Sent earlier</h4>
          <ol className="edit-list">
            {earlier.map((e) => (
              <EarlierEdit key={e.id} edit={e} onWithdraw={onWithdraw} />
            ))}
          </ol>
        </section>
      )}
      {edits.length > 0 && (
        <footer className="edits-foot">
          <button type="button" className="primary" onClick={send} disabled={!toSend}>
            {toSend
              ? `Send ${toSend === 1 ? '1 edit' : `${toSend} edits`} to Claude`
              : edits.some((t) => held.has(t.edit.id))
                ? 'Pick a version to send'
                : 'All edits sent'}
          </button>
          {sendError && (
            <p className="edits-error" role="alert">
              Couldn’t reach the canvas server. Is it still running?
            </p>
          )}
        </footer>
      )}
    </section>
  );
}
