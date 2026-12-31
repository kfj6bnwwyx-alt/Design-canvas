import { type CommentMessage, isOutside, outsideName } from '../shared/comment.ts';
import { ago, outsideTitle } from './threads.ts';

/** Who wrote a message, whether it came from a published board's issue, and how long ago. */
export function Byline({ message }: { message: CommentMessage }) {
  const outside = isOutside(message);
  const name = outside ? outsideName(message) : message.author.name;
  return (
    <span className="thread-byline">
      <span className={`avatar is-${message.author.kind}`} aria-hidden="true">
        {(name.trim()[0] ?? '?').toUpperCase()}
      </span>
      <span className="thread-author">{name}</span>
      {outside && (
        <span className="thread-outside" title={outsideTitle(message)}>
          GitHub
        </span>
      )}
      <time dateTime={message.createdAt} title={new Date(message.createdAt).toLocaleString()}>
        {ago(message.createdAt)}
      </time>
    </span>
  );
}
