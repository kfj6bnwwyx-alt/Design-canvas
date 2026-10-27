import { useState } from 'react';
import type { EditSink } from './delivery.ts';
import { toPayload, type TrackedEdit } from './edits.ts';

interface Props {
  edits: TrackedEdit[];
  selectedId: string | null;
  sink: EditSink;
  onSelect: (elementId: string) => void;
  onRemove: (t: TrackedEdit) => void;
  onResetAll: () => void;
}

export function EditsList({ edits, selectedId, sink, onSelect, onRemove, onResetAll }: Props) {
  const [sent, setSent] = useState(false);
  const send = async () => {
    await sink.send(toPayload(edits));
    setSent(true);
    setTimeout(() => setSent(false), 1500);
  };

  return (
    <section className="edits">
      <header className="edits-head">
        <h2>
          Pending edits <span className="count">{edits.length}</span>
        </h2>
      </header>
      {edits.length === 0 ? (
        <p className="empty">Changes you make show up here, ready to send to Claude.</p>
      ) : (
        <ol className="edit-list">
          {edits.map((t) => (
            <li key={t.edit.id} className={t.elementId === selectedId ? 'is-selected' : undefined}>
              <div className="edit-head">
                <button className="edit-target" onClick={() => onSelect(t.elementId)} title={t.edit.element.selector}>
                  <span className="edit-id">{t.edit.id}</span>
                  <code>{t.edit.element.selector}</code>
                </button>
                <button className="icon" onClick={() => onRemove(t)} title="Discard this edit and its preview" aria-label="Discard edit">
                  ×
                </button>
              </div>
              <ul className="changes">
                {t.edit.changes.map((c) => (
                  <li key={c.prop}>
                    <span className="prop">{c.prop}</span>
                    <span className="from">{c.from}</span>
                    <span className="arrow">→</span>
                    <span className="to">{c.to}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      <footer className="edits-foot">
        <button className="btn ghost" onClick={onResetAll} disabled={!edits.length}>
          Reset all
        </button>
        <button className="btn primary" onClick={send} disabled={!edits.length}>
          {sent ? 'Copied' : sink.label}
        </button>
      </footer>
    </section>
  );
}
