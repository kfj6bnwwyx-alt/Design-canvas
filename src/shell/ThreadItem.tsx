import { describeAnchor, type Thread } from '../shared/comment.ts';
import type { EditHolds } from '../shared/editHolds.ts';
import { threadMentions } from '../shared/mentions.ts';
import { useAgentName } from './agentName.ts';
import { Byline } from './Byline.tsx';
import { MessageText } from './MentionField.tsx';
import { usePageName } from './pageName.ts';
import { claudeState, waitingText } from './threads.ts';
import { useThreadHold } from './useThreadHold.ts';

interface Props {
  thread: Thread;
  detached: Set<string>;
  moved: Set<string>;
  onOpen: (id: string | null) => void;
  names: string[];
  me: string;
  holds: EditHolds;
}

/** A thread in the list: its first message and where it stands. */
export function ThreadItem({ thread: t, detached, moved, onOpen, names, me, holds }: Props) {
  const hold = useThreadHold(holds, t.id);
  const agent = useAgentName();
  const nameOf = usePageName();
  const first = t.messages[0];
  const replies = t.messages.length - 1;
  const claude = claudeState(t);
  const meta = [
    describeAnchor(t.anchor, nameOf),
    t.breakpoint,
    replies > 0 && `${replies} ${replies === 1 ? 'reply' : 'replies'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li>
      <button type="button" className="thread-item" onClick={() => onOpen(t.id)}>
        <Byline message={first} />
        <span className="thread-body">
          <MessageText body={first.body} names={names} />
        </span>
        <span className="thread-meta" title={meta}>
          {meta}
        </span>
        {detached.has(t.id) ? (
          <span className="thread-flag">Can’t find its element</span>
        ) : (
          moved.has(t.id) && <span className="thread-flag">Its element may have changed</span>
        )}
        {claude && (
          <span className={`claude-state is-${claude}`}>
            {claude === 'waiting' ? waitingText(hold, agent) : `${agent} replied`}
          </span>
        )}
        {!t.resolved && me && threadMentions(t, me) && <span className="mentions-you">Mentions you</span>}
      </button>
    </li>
  );
}
