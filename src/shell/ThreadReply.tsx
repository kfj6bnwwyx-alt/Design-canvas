import { useState } from 'react';
import { MentionField } from './MentionField.tsx';

interface Props {
  resolved: boolean;
  names: string[];
  busy: boolean;
  /** What went wrong with the thread's last action, not only a reply. */
  error: string;
  /** Sends the reply; true when it went through, which clears the field. */
  onReply: (body: string) => Promise<boolean>;
}

/** The reply box at the bottom of a thread. */
export function ThreadReply({ resolved, names, busy, error, onReply }: Props) {
  const [body, setBody] = useState('');
  const reply = async () => {
    if (!body.trim() || busy) return;
    if (await onReply(body)) setBody('');
  };
  return (
    <form
      className="thread-reply"
      onSubmit={(e) => {
        e.preventDefault();
        reply();
      }}
    >
      <MentionField
        label="Reply"
        placeholder={resolved ? 'Reply (reopens the thread)' : 'Reply. @ to mention'}
        value={body}
        names={names}
        onChange={setBody}
        onSubmit={reply}
        onEscape={(el) => el.blur()}
      />
      {error && (
        <p className="comment-error" role="alert">
          {error}
        </p>
      )}
      <div className="comment-actions">
        <button type="submit" className="primary-btn" disabled={!body.trim() || busy}>
          Reply <kbd className="btn-kbd">⌘↵</kbd>
        </button>
      </div>
    </form>
  );
}
