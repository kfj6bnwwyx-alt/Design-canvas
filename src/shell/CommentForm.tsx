import { useState } from 'react';
import { MentionField } from './MentionField.tsx';
import { useBusyAction } from './useBusyAction.ts';
import './Comments.css';

interface Props {
  /** Who can be mentioned. */
  names: string[];
  onPost: (body: string) => Promise<unknown>;
  onCancel: () => void;
  /** What the box starts with. */
  initial?: string;
  /** What's typed so far, as it changes. */
  onType?: (body: string) => void;
}

/** A new comment being written: beside its spot on the board, or in an open document. */
export function CommentForm({ names, onPost, onCancel, onType, initial = '' }: Props) {
  const [body, setBody] = useState(initial);
  const { busy, error, act } = useBusyAction('Could not post');
  const post = () => {
    if (body.trim() && !busy) act(() => onPost(body));
  };
  return (
    <form
      className="comment-card"
      onSubmit={(e) => {
        e.preventDefault();
        post();
      }}
    >
      <MentionField
        autoFocus
        label="Comment"
        placeholder="Add a comment. @ to mention"
        value={body}
        names={names}
        onChange={(text) => {
          setBody(text);
          onType?.(text);
        }}
        onSubmit={post}
        onEscape={onCancel}
      />
      {error && (
        <p className="comment-error" role="alert">
          {error}
        </p>
      )}
      <div className="comment-actions">
        <button type="button" className="link-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="primary-btn" disabled={!body.trim() || busy}>
          Post <kbd className="btn-kbd">⌘↵</kbd>
        </button>
      </div>
    </form>
  );
}
