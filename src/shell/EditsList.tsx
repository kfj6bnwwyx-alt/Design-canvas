import { useState } from 'react';
import type { EditSink } from './delivery.ts';
import { type TrackedEdit, toPayload } from './edits.ts';
import { CloseIcon, CopyIcon, ResetIcon } from './icons.tsx';

interface Props {
  edits: TrackedEdit[];
  selectedId: string | null;
  sink: EditSink;
  /** `Tailwind` or `Bootstrap` for the off-scale warning; empty without a CSS framework. */
  scaleName: string;
  onSelect: (t: TrackedEdit) => void;
  onRemove: (t: TrackedEdit) => void;
  onResetAll: () => void;
}

export function EditsList({ edits, selectedId, sink, scaleName, onSelect, onRemove, onResetAll }: Props) {
  const [sent, setSent] = useState(false);
  const send = async () => {
    await sink.send(toPayload(edits));
    setSent(true);
    setTimeout(() => setSent(false), 1500);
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
          className={`icon${sent ? ' done' : ''}`}
          onClick={send}
          disabled={!edits.length}
          title={sent ? 'Copied' : sink.label}
          aria-label={sink.label}
        >
          <CopyIcon />
        </button>
      </header>
      {edits.length > 0 && (
        <ol className="edit-list">
          {edits.map((t) => (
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
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
