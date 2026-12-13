import { useState } from 'react';
import type { Thread } from '../shared/comment.ts';
import { Byline } from './Byline.tsx';
import { MentionField, MessageText } from './MentionField.tsx';
import { placeCard } from './pins.ts';
import { useBusyAction } from './useBusyAction.ts';
import { useFitInParent } from './useFitInParent.ts';

interface Props {
  thread: Thread;
  /** Where its pin is, in px in the comment layer. */
  pin: { left: number; top: number };
  /** Who can be mentioned in a reply. */
  names: string[];
  onReply: (id: string, body: string) => Promise<unknown>;
  onResolve: (id: string, resolved: boolean) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onClose: () => void;
}

/** A comment floating beside its pin: read it, respond, mark it complete or delete it. */
export function CommentCard({ thread: t, pin, names, onReply, onResolve, onDelete, onClose }: Props) {
  const { ref, size, area } = useFitInParent<HTMLElement>({ width: 280, height: 200 });
  const [body, setBody] = useState('');
  const { busy, error, act } = useBusyAction();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const reply = async () => {
    if (!body.trim() || busy) return;
    if (await act(() => onReply(t.id, body))) setBody('');
  };
  const complete = async () => {
    if (await act(() => onResolve(t.id, !t.resolved))) onClose();
  };
  const remove = async () => {
    if (await act(() => onDelete(t.id))) onClose();
  };

  return (
    <section
      ref={ref}
      className="comment-card comment-float"
      aria-label="Comment"
      style={placeCard(pin, size, area)}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <ol className="comment-messages scrolls-itself">
        {t.messages.map((m) => (
          <li key={m.id}>
            <Byline message={m} />
            <p className="message-body">
              <MessageText body={m.body} names={names} />
            </p>
          </li>
        ))}
      </ol>
      <form
        className="comment-respond"
        onSubmit={(e) => {
          e.preventDefault();
          reply();
        }}
      >
        <MentionField
          label="Respond"
          placeholder={t.resolved ? 'Respond (reopens it)' : 'Respond. @ to mention'}
          value={body}
          names={names}
          onChange={setBody}
          onSubmit={reply}
          onEscape={onClose}
        />
        {error && (
          <p className="comment-error" role="alert">
            {error}
          </p>
        )}
        {confirmDelete ? (
          <div className="comment-actions">
            <span className="hint">Delete for everyone?</span>
            <button type="button" className="text-btn" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
            <button type="button" className="text-btn danger" disabled={busy} onClick={remove}>
              Delete
            </button>
          </div>
        ) : (
          <div className="comment-actions">
            <button type="button" className="text-btn danger" onClick={() => setConfirmDelete(true)}>
              Delete
            </button>
            <button type="button" className="text-btn comment-complete" disabled={busy} onClick={complete}>
              {t.resolved ? 'Reopen' : 'Mark complete'}
            </button>
            <button type="submit" className="primary-btn" disabled={!body.trim() || busy}>
              Respond <kbd className="btn-kbd">⌘↵</kbd>
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
