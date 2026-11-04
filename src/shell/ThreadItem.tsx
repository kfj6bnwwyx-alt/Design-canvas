import { describeAnchor, type Thread } from '../shared/comment.ts';
import { threadMentions } from '../shared/mentions.ts';
import { useAgentName } from './agentName.ts';
import { Byline } from './Byline.tsx';
import { MessageText } from './MentionField.tsx';
import { claudeState } from './threads.ts';

const stateLabel = (state: 'waiting' | 'answered', agent: string) =>
  state === 'waiting' ? `Waiting for ${agent}` : `${agent} replied`;

interface Props {
  thread: Thread;
  detached: Set<string>;
  moved: Set<string>;
  onOpen: (id: string | null) => void;
  names: string[];
  me: string;
}

/** A thread in the list: its first message and where it stands. */
export function ThreadItem({ thread: t, detached, moved, onOpen, names, me }: Props) {
  const agent = useAgentName();
  const first = t.messages[0];
  const replies = t.messages.length - 1;
  const claude = claudeState(t);
  return (
    <li>
      <button type="button" className="thread-item" onClick={() => onOpen(t.id)}>
        <Byline message={first} />
        <span className="thread-body">
          <MessageText body={first.body} names={names} />
        </span>
        <span className="thread-meta">
          {describeAnchor(t.anchor)}
          {t.breakpoint ? ` · ${t.breakpoint}` : ''}
          {replies > 0 && ` · ${replies} ${replies === 1 ? 'reply' : 'replies'}`}
        </span>
        {detached.has(t.id) ? (
          <span className="thread-flag">Can’t find its element</span>
        ) : (
          moved.has(t.id) && <span className="thread-flag">Its element may have changed</span>
        )}
        {claude && <span className={`claude-state is-${claude}`}>{stateLabel(claude, agent)}</span>}
        {!t.resolved && me && threadMentions(t, me) && <span className="mentions-you">Mentions you</span>}
      </button>
    </li>
  );
}
