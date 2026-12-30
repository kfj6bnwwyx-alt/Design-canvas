import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Turn } from '../shared/claude.ts';
import { restOn } from './panelFocus.ts';
import { type QueuedAsk, type QueueEdit, queuedAsks, tooLate } from './queueView.ts';
import { isSendKey } from './sendKey.ts';

interface Props {
  turns: Turn[];
  /** Whether it was in time. */
  onReword: (id: string, prompt: string) => Promise<boolean>;
  onRemove: (id: string) => void;
  /** What was typed for a request that started meanwhile, to go on with in the message box. */
  onKeep: (text: string) => void;
}

function EditRow({
  edit,
  onType,
  onSave,
  onCancel,
}: {
  edit: QueueEdit;
  onType: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const canSave = !!edit.text.trim();
  const onKeyDown = (e: KeyboardEvent) => {
    if (isSendKey(e)) {
      e.preventDefault();
      if (canSave) onSave();
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
    }
  };
  return (
    <>
      <textarea
        // biome-ignore lint/a11y/noAutofocus: pressing Edit asks to type here
        autoFocus
        rows={2}
        aria-label="Change this request"
        value={edit.text}
        onChange={(e) => onType(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="claude-queue-actions">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" disabled={!canSave} onClick={onSave}>
          Save
        </button>
      </div>
    </>
  );
}

function AskRow({ ask, onEdit, onRemove }: { ask: QueuedAsk; onEdit: () => void; onRemove: () => void }) {
  return (
    <>
      <div className="claude-asked" title={ask.text}>
        {ask.about && <span className="claude-about">{ask.about}</span>}
        <span className="claude-queue-text">{ask.text}</span>
      </div>
      <p className="claude-note">{ask.why}</p>
      <div className="claude-queue-actions">
        {ask.editable && (
          <button type="button" aria-label={`Edit: ${ask.name}`} onClick={onEdit}>
            Edit
          </button>
        )}
        <button type="button" aria-label={`Remove: ${ask.name}`} onClick={onRemove}>
          Remove
        </button>
      </div>
    </>
  );
}

/** Too late to change it: what was typed is given back rather than lost. */
function LateNote({ why, onKeep, onDiscard }: { why: string; onKeep: () => void; onDiscard: () => void }) {
  return (
    <div className="claude-queue-late" role="alert">
      <p>{why}</p>
      <div className="claude-queue-actions">
        <button type="button" onClick={onDiscard}>
          Discard my change
        </button>
        <button type="button" onClick={onKeep}>
          Move it to the message box
        </button>
      </div>
    </div>
  );
}

/** The requests waiting their turn, between the conversation and the message box: each with why, and a way out. */
export function QueueSection({ turns, onReword, onRemove, onKeep }: Props) {
  const [edit, setEdit] = useState<QueueEdit | null>(null);
  const section = useRef<HTMLElement>(null);
  const queue = queuedAsks(turns);
  const late = edit && tooLate(edit, turns);
  // It started with nothing changed: there's nothing to give back.
  if (late === '') setEdit(null);
  if (!queue.length && !late) return null;

  /** Closes the box and puts the focus back on its request: on the body, ⌫ would delete the selected screen. */
  const done = (id: string) => {
    flushSync(() => setEdit(null));
    const to = section.current?.querySelector<HTMLElement>(`[data-turn="${CSS.escape(id)}"] button`);
    if (to) restOn(to);
  };

  /** The late note's buttons go when pressed: the focus goes to the message box. */
  const settle = (keep: string | null) => {
    const box = section.current?.closest('.claude-side')?.querySelector<HTMLElement>('.claude-compose textarea');
    flushSync(() => {
      if (keep !== null) onKeep(keep);
      setEdit(null);
    });
    if (box) restOn(box);
  };

  const save = async () => {
    if (edit && (await onReword(edit.id, edit.text.trim()))) done(edit.id);
  };

  return (
    <section ref={section} className="claude-queue" aria-label="Queue">
      {!!queue.length && <p className="claude-queue-count" aria-live="polite">{`${queue.length} in the queue`}</p>}
      {edit && late && <LateNote why={late} onDiscard={() => settle(null)} onKeep={() => settle(edit.text.trim())} />}
      <ol>
        {queue.map((ask) => (
          <li key={ask.id} className="claude-turn" data-turn={ask.id}>
            {edit?.id === ask.id ? (
              <EditRow
                edit={edit}
                onType={(text) => setEdit({ ...edit, text })}
                onSave={save}
                onCancel={() => done(ask.id)}
              />
            ) : (
              <AskRow
                ask={ask}
                onEdit={() => setEdit({ id: ask.id, was: ask.text, text: ask.text })}
                onRemove={() => onRemove(ask.id)}
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
