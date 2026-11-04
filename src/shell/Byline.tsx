import type { CommentMessage } from '../shared/comment.ts';
import { ago } from './threads.ts';

/** Who wrote a message, and how long ago. */
export function Byline({ message }: { message: CommentMessage }) {
  return (
    <span className="thread-byline">
      <span className={`avatar is-${message.author.kind}`} aria-hidden="true">
        {(message.author.name.trim()[0] ?? '?').toUpperCase()}
      </span>
      <span className="thread-author">{message.author.name}</span>
      <time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString()}>
        {ago(message.createdAt)}
      </time>
    </span>
  );
}
