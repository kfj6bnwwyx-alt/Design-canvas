import { useState } from 'react';
import type { Edit } from '../shared/edit.ts';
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
}

const STATE_LABEL: Record<SendState, string> = {
  unsent: 'Not sent',
  changed: 'Changed since sent',
  pending: 'Waiting for Claude',
  applied: 'Applied, checking…',
  verified: 'Verified',
  failed: 'Failed',
};

export function EditsList(props: Props) {
  const { edits, selectedId, sink, scaleName, sent, onSend, onSelect, onRemove, onResetAll } = props;
  const [copied, setCopied] = useState(false);
  const [sendError, setSendError] = useState(false);
  const toSend = needsSending(edits, sent).length;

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
          {edits.map((t) => {
            const state = sendState(t, sent[t.edit.id]);
            const reason = state === 'failed' ? sent[t.edit.id]?.reason : undefined;
            return (
              <li key={t.edit.id} className={t.elementId === selectedId ? 'is-selected' : undefined}>
                <div className="edit-head">
                  <button
                    type="button"
                    className="edit-target"
                    onClick={() => onSelect(t)}
                    title={t.edit.element.selector}
                  >
                    <code>{t.edit.element.selector}</code>
                  </button>
                  <button
                    type="button"
                    className="icon"
                    onClick={() => onRemove(t)}
                    title="Discard edit"
                    aria-label="Discard edit"
                  >
                    <CloseIcon />
                  </button>
                </div>
                <ul className="changes">
                  {t.edit.changes.map((c) => (
                    <li key={c.prop + (c.media ?? '')} className={c.offScale ? 'is-off-scale' : undefined}>
                      <span className="prop" title={c.media}>
                        {c.prop}
                        {c.breakpoint && <span className="bp">{c.breakpoint}</span>}
                      </span>
                      <span className="from">{c.from}</span>
                      <span className="to">{c.to}</span>
                      {c.offScale && (
                        <span
                          className="off-scale"
                          title="Sent as an arbitrary value. Step with ↑/↓ to snap onto the scale."
                        >
                          Off the {scaleName} scale
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <p className={`edit-state is-${state}`} title={reason}>
                  {STATE_LABEL[state]}
                  {reason && <span className="edit-reason">: {reason}</span>}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      {edits.length > 0 && (
        <footer className="edits-foot">
          <button type="button" className="primary" onClick={send} disabled={!toSend}>
            {toSend ? `Send ${toSend === 1 ? '1 edit' : `${toSend} edits`} to Claude` : 'All edits sent'}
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
