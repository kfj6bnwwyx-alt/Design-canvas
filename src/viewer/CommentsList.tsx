import { useEffect, useRef } from 'react';
import { describeAnchor, type Thread } from '../shared/comment.ts';
import { ago } from '../shell/threads.ts';
import '../shell/Comments.css';

interface Props {
  /** In the order to list them: open first. */
  threads: Thread[];
  numbers: Map<string, number>;
  /** Threads with a pin somewhere on the board. */
  placed: Set<string>;
  selectedId: string | null;
  onSelect: (threadId: string | null) => void;
}

function Message({ message }: { message: Thread['messages'][number] }) {
  return (
    <>
      <span className="thread-byline">
        <span className={`avatar is-${message.author.kind}`} aria-hidden="true">
          {(message.author.name.trim()[0] ?? '?').toUpperCase()}
        </span>
        <span className="thread-author">{message.author.name}</span>
        <time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString()}>
          {ago(message.createdAt)}
        </time>
      </span>
      {/* Text, never markup: a board is read from a file anyone could have written. */}
      <span className="message-text">{message.body}</span>
    </>
  );
}

function Card({
  thread: t,
  number,
  placed,
  selected,
  onSelect,
}: {
  thread: Thread;
  number: number;
  placed: boolean;
  selected: boolean;
  onSelect: (id: string | null) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  const [first, ...replies] = t.messages;
  return (
    <li
      ref={ref}
      className={`viewer-thread${selected ? ' is-selected' : ''}${t.resolved ? ' is-resolved' : ''}`}
      data-thread={t.id}
    >
      <button
        type="button"
        className="thread-item"
        aria-pressed={selected}
        onClick={() => onSelect(selected ? null : t.id)}
      >
        <span className="thread-head-row">
          <span className="thread-number" aria-hidden="true">
            {number}
          </span>
          <span className="thread-meta">{describeAnchor(t.anchor)}</span>
          {t.resolved && <span className="thread-state">Resolved</span>}
        </span>
        {first && <Message message={first} />}
        {!selected && replies.length > 0 && (
          <span className="thread-meta">
            {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
          </span>
        )}
        {!placed && <span className="thread-flag">Not placed on the board</span>}
      </button>
      {selected && replies.length > 0 && (
        <ol className="messages">
          {replies.map((m) => (
            <li key={m.id}>
              <Message message={m} />
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** The panel's list of comments: open first, resolved after and dimmed. */
export function CommentsList({ threads, numbers, placed, selectedId, onSelect }: Props) {
  return (
    <section className="viewer-comments" id="viewer-comments" aria-label="Comments">
      {threads.length ? (
        <ol className="thread-list">
          {threads.map((t) => (
            <Card
              key={t.id}
              thread={t}
              number={numbers.get(t.id) ?? 0}
              placed={placed.has(t.id)}
              selected={t.id === selectedId}
              onSelect={onSelect}
            />
          ))}
        </ol>
      ) : (
        <p className="hint comments-empty">No comments on this board.</p>
      )}
    </section>
  );
}
