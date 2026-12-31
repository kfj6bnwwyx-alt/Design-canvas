import { useState } from 'react';
import type { SendState } from '../model/editSending.ts';
import { describeAnchor, type Thread } from '../shared/comment.ts';
import type { EditHolds } from '../shared/editHolds.ts';
import { useAgentName } from './agentName.ts';
import { Byline } from './Byline.tsx';
import { MessageText } from './MentionField.tsx';
import { usePageName } from './pageName.ts';
import { ThreadReply } from './ThreadReply.tsx';
import { claudeState, linkedSummary, outsideHint, waitingHint, waitingText } from './threads.ts';
import { useBusyAction } from './useBusyAction.ts';
import { useThreadHold } from './useThreadHold.ts';

export interface ThreadViewProps {
  /** Threads whose element no screen showing their page can find. */
  detached: Set<string>;
  /** Threads whose element was found by a fallback, so may be the wrong one. */
  moved: Set<string>;
  /** The thread waiting for a click to pin it somewhere new, if any. */
  repinning: string | null;
  onOpen: (id: string | null) => void;
  onReply: (id: string, body: string) => Promise<unknown>;
  onResolve: (id: string, resolved: boolean) => Promise<unknown>;
  /** Hand a thread to Claude (true) or take it back (false). */
  onAsk: (id: string, asking: boolean) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onRepin: (id: string | null) => void;
  /** A change that failed outside the panel (re-pinning), to show. */
  error?: string;
  /** Who can be mentioned: Claude, you, and everyone who has commented. */
  names: string[];
  /** Who has each asked thread that someone has taken. */
  holds: EditHolds;
  /** Where each edit Claude suggested for a thread stands, by thread id. */
  linkedEdits: (threadId: string) => SendState[];
}

/** One thread with its replies. */
export function ThreadView({ thread: t, ...props }: { thread: Thread } & ThreadViewProps) {
  const agent = useAgentName();
  const { busy, error, act } = useBusyAction();
  const linked = linkedSummary(props.linkedEdits(t.id), agent);
  const remove = async () => {
    if (await act(() => props.onDelete(t.id))) props.onOpen(null);
  };

  return (
    <section className="comments thread" aria-label="Thread">
      <div className="thread-head">
        <button type="button" className="link-btn" onClick={() => props.onOpen(null)}>
          ← All comments
        </button>
        <button
          type="button"
          className="text-btn"
          disabled={busy}
          onClick={() => act(() => props.onResolve(t.id, !t.resolved))}
        >
          {t.resolved ? 'Reopen' : 'Resolve'}
        </button>
      </div>
      {props.error && <p className="thread-flag is-block">{props.error}</p>}
      <ThreadPlace thread={t} {...props} />
      <ClaudeRow thread={t} holds={props.holds} busy={busy} onAsk={(asking) => act(() => props.onAsk(t.id, asking))} />
      {linked && (
        <p className="thread-linked" title="The canvas resolves the thread once every one is verified.">
          {linked}
        </p>
      )}
      <ol className="messages">
        {t.messages.map((m) => (
          <li key={m.id}>
            <Byline message={m} />
            <p className="message-body">
              <MessageText body={m.body} names={props.names} />
            </p>
          </li>
        ))}
      </ol>
      <ThreadReply
        resolved={t.resolved}
        names={props.names}
        busy={busy}
        error={error}
        onReply={(body) => act(() => props.onReply(t.id, body))}
      />
      <ThreadDelete busy={busy} onDelete={remove} />
    </section>
  );
}

/** Where the thread is pinned, whether that still holds, and moving the pin. */
function ThreadPlace({
  thread: t,
  detached,
  moved,
  repinning: repinningId,
  onRepin,
}: { thread: Thread } & Pick<ThreadViewProps, 'detached' | 'moved' | 'repinning' | 'onRepin'>) {
  const repinning = repinningId === t.id;
  const nameOf = usePageName();
  const where = `${describeAnchor(t.anchor, nameOf)}${t.breakpoint ? ` · left on ${t.breakpoint}` : ''}`;
  return (
    <>
      <p className="thread-where" title={where}>
        {where}
      </p>
      {t.issue && (
        <p className="thread-issue">
          <a href={t.issue.url} target="_blank" rel="noreferrer noopener">
            GitHub issue #{t.issue.number}
          </a>
        </p>
      )}
      {detached.has(t.id) && !repinning && <p className="thread-flag is-block">Can’t find its element on this page.</p>}
      {moved.has(t.id) && !repinning && (
        <p className="thread-flag is-block">Its element changed; check the pin is on the right one.</p>
      )}
      {repinning ? (
        <p className="thread-flag is-block is-info">
          Click an element, a screen or the canvas to pin this thread there.{' '}
          <button type="button" className="link-btn inline" onClick={() => onRepin(null)}>
            Cancel
          </button>
        </p>
      ) : (
        <button type="button" className="link-btn thread-repin" onClick={() => onRepin(t.id)}>
          Pin somewhere else
        </button>
      )}
    </>
  );
}

/** Ask Claude about this thread, see that it's waiting, or take it back. */
function ClaudeRow({
  thread: t,
  holds,
  busy,
  onAsk,
}: {
  thread: Thread;
  holds: EditHolds;
  busy: boolean;
  onAsk: (asking: boolean) => void;
}) {
  const hold = useThreadHold(holds, t.id);
  const agent = useAgentName();
  const state = claudeState(t);
  if (t.resolved) return null;
  if (state === 'waiting') {
    return (
      <p className="claude-row">
        <span className="claude-state is-waiting">{waitingText(hold, agent)}</span>
        <span className="hint">{waitingHint(hold, agent)}</span>
        <button type="button" className="link-btn inline" disabled={busy} onClick={() => onAsk(false)}>
          Stop asking
        </button>
      </p>
    );
  }
  return (
    <p className="claude-row">
      <button type="button" className="text-btn ask-claude" disabled={busy} onClick={() => onAsk(true)}>
        {state === 'answered' ? `Ask ${agent} again` : `Ask ${agent}`}
      </button>
      <span className="hint">
        {outsideHint(t, agent) ??
          (state === 'answered' ? 'Or reply to follow up.' : `${agent} reads the thread and answers here.`)}
      </span>
    </p>
  );
}

/** Deleting a thread, with a second step: it goes for everyone. */
function ThreadDelete({ busy, onDelete }: { busy: boolean; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="thread-foot">
      {confirming ? (
        <>
          <span className="hint">Delete this thread for everyone?</span>
          <button type="button" className="text-btn" onClick={() => setConfirming(false)}>
            Keep
          </button>
          <button type="button" className="text-btn danger" disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </>
      ) : (
        <button type="button" className="text-btn danger" onClick={() => setConfirming(true)}>
          Delete thread
        </button>
      )}
    </div>
  );
}
