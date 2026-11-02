import { useState } from 'react';
import { awaitingClaude, type CommentMessage, describeAnchor, pageOf, type Thread } from '../shared/comment.ts';
import { threadMentions } from '../shared/mentions.ts';
import { samePage } from './board.ts';
import type { SendState } from './edits.ts';
import { MentionField, MessageText } from './MentionField.tsx';

interface Props {
  threads: Thread[];
  openId: string | null;
  /** The active screen's page, for "This page". */
  page: string;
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
  /** Your name, for "Mentions you". */
  me: string;
  /** Who can be mentioned: Claude, you, and everyone who has commented. */
  names: string[];
  /** Where each edit Claude suggested for a thread stands, by thread id. */
  linkedEdits: (threadId: string) => SendState[];
}

/**
 * Where a thread stands with Claude: waiting for its answer, answered (Claude
 * spoke last since it was asked), or not involved.
 */
export function claudeState(t: Thread): 'waiting' | 'answered' | null {
  if (awaitingClaude(t)) return 'waiting';
  const last = t.messages[t.messages.length - 1];
  return t.askedClaude && !t.resolved && last.author.kind === 'claude' ? 'answered' : null;
}

const CLAUDE_LABEL = { waiting: 'Waiting for Claude', answered: 'Claude replied' };

const LINKED_LABEL: Record<SendState, string> = {
  unsent: 'not sent',
  changed: 'changed since sent',
  pending: 'waiting for Claude',
  applied: 'checking',
  verified: 'verified',
  failed: 'failed',
};

/**
 * The edits a thread became, as one line: "2 edits from this thread: 1 verified,
 * 1 not sent". Empty when it has none.
 */
export function linkedSummary(states: SendState[]): string {
  if (!states.length) return '';
  const counts = new Map<SendState, number>();
  for (const s of states) counts.set(s, (counts.get(s) ?? 0) + 1);
  const parts = [...counts].map(([s, n]) => `${n} ${LINKED_LABEL[s]}`);
  const what = states.length === 1 ? '1 edit' : `${states.length} edits`;
  return `${what} from this thread: ${parts.join(', ')}`;
}

/** "now", "5m", "3h", then the date: how long ago, as a thread list shows it. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** The panel's Comments view: every thread, filtered, or one thread with its replies. */
export function CommentsPanel(props: Props) {
  const { threads, openId, page } = props;
  const [show, setShow] = useState<'open' | 'resolved'>('open');
  const [onlyPage, setOnlyPage] = useState(false);
  const open = openId ? threads.find((t) => t.id === openId) : undefined;
  if (open) return <ThreadView key={open.id} thread={open} {...props} />;

  const onPage = (t: Thread) => {
    const p = pageOf(t.anchor);
    return p !== null && samePage(p, page);
  };
  const shown = threads
    .filter((t) => (show === 'resolved' ? t.resolved : !t.resolved) && (!onlyPage || onPage(t)))
    .reverse();
  const lost = shown.filter((t) => props.detached.has(t.id));
  const found = shown.filter((t) => !props.detached.has(t.id));
  const item = (t: Thread) => <ThreadItem key={t.id} thread={t} {...props} />;

  return (
    <section className="comments" aria-label="Comments">
      <div className="scope" role="radiogroup" aria-label="Show">
        {(['open', 'resolved'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={show === v}
            className={show === v ? 'on' : ''}
            onClick={() => setShow(v)}
          >
            {v === 'open' ? 'Open' : 'Resolved'}
          </button>
        ))}
      </div>
      <label className="comments-filter">
        <input type="checkbox" checked={onlyPage} onChange={(e) => setOnlyPage(e.target.checked)} />
        Only {page}
      </label>
      {shown.length ? (
        <>
          <ol className="thread-list">{found.map(item)}</ol>
          {lost.length > 0 && (
            <>
              <h3 className="thread-group">Can’t find their element</h3>
              <p className="hint thread-group-hint">
                The page changed beyond recognition, or the element is gone. Open one and pin it again.
              </p>
              <ol className="thread-list">{lost.map(item)}</ol>
            </>
          )}
        </>
      ) : (
        <p className="hint comments-empty">
          {!threads.length
            ? 'No comments yet. Press C, then click an element, a screen or the canvas.'
            : show === 'resolved'
              ? 'No resolved threads.'
              : 'No open threads here.'}
        </p>
      )}
    </section>
  );
}

function ThreadItem({ thread: t, detached, moved, onOpen, names, me }: { thread: Thread } & Props) {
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
        {claude && <span className={`claude-state is-${claude}`}>{CLAUDE_LABEL[claude]}</span>}
        {!t.resolved && me && threadMentions(t, me) && <span className="mentions-you">Mentions you</span>}
      </button>
    </li>
  );
}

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

function ThreadView({ thread: t, ...props }: { thread: Thread } & Props) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const reply = async () => {
    if (!body.trim() || busy) return;
    if (await act(() => props.onReply(t.id, body))) setBody('');
  };
  const repinning = props.repinning === t.id;
  const linked = linkedSummary(props.linkedEdits(t.id));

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
      <p className="thread-where">
        {describeAnchor(t.anchor)}
        {t.breakpoint ? ` · left on ${t.breakpoint}` : ''}
      </p>
      {props.detached.has(t.id) && !repinning && (
        <p className="thread-flag is-block">Can’t find its element on this page.</p>
      )}
      {props.moved.has(t.id) && !repinning && (
        <p className="thread-flag is-block">Its element changed; check the pin is on the right one.</p>
      )}
      {repinning ? (
        <p className="thread-flag is-block is-info">
          Click an element, a screen or the canvas to pin this thread there.{' '}
          <button type="button" className="link-btn inline" onClick={() => props.onRepin(null)}>
            Cancel
          </button>
        </p>
      ) : (
        <button type="button" className="link-btn thread-repin" onClick={() => props.onRepin(t.id)}>
          Pin somewhere else
        </button>
      )}
      <ClaudeRow thread={t} busy={busy} onAsk={(asking) => act(() => props.onAsk(t.id, asking))} />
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
      <form
        className="thread-reply"
        onSubmit={(e) => {
          e.preventDefault();
          reply();
        }}
      >
        <MentionField
          label="Reply"
          placeholder={t.resolved ? 'Reply (reopens the thread)' : 'Reply. @ to mention'}
          value={body}
          names={props.names}
          onChange={setBody}
          onSubmit={reply}
          onEscape={(el) => el.blur()}
        />
        {error && <p className="comment-error">{error}</p>}
        <div className="comment-actions">
          <button type="submit" className="primary-btn" disabled={!body.trim() || busy}>
            Reply <kbd className="btn-kbd">⌘↵</kbd>
          </button>
        </div>
      </form>
      <div className="thread-foot">
        {confirmDelete ? (
          <>
            <span className="hint">Delete this thread for everyone?</span>
            <button type="button" className="text-btn" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
            <button
              type="button"
              className="text-btn danger"
              disabled={busy}
              onClick={async () => {
                if (await act(() => props.onDelete(t.id))) props.onOpen(null);
              }}
            >
              Delete
            </button>
          </>
        ) : (
          <button type="button" className="text-btn danger" onClick={() => setConfirmDelete(true)}>
            Delete thread
          </button>
        )}
      </div>
    </section>
  );
}

/** Ask Claude about this thread, see that it's waiting, or take it back. */
function ClaudeRow({ thread: t, busy, onAsk }: { thread: Thread; busy: boolean; onAsk: (asking: boolean) => void }) {
  const state = claudeState(t);
  if (t.resolved) return null;
  if (state === 'waiting') {
    return (
      <p className="claude-row">
        <span className="claude-state is-waiting">Waiting for Claude</span>
        <span className="hint">Claude picks it up with your edits.</span>
        <button type="button" className="link-btn inline" disabled={busy} onClick={() => onAsk(false)}>
          Stop asking
        </button>
      </p>
    );
  }
  return (
    <p className="claude-row">
      <button type="button" className="text-btn ask-claude" disabled={busy} onClick={() => onAsk(true)}>
        {state === 'answered' ? 'Ask Claude again' : 'Ask Claude'}
      </button>
      <span className="hint">
        {state === 'answered' ? 'Or reply to follow up.' : 'Claude reads the thread and answers here.'}
      </span>
    </p>
  );
}
