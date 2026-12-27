import { type ReactNode, useRef, useState } from 'react';
import type { AgentSaying } from '../shared/agentStatus.ts';
import {
  type Approval,
  type AskRequest,
  type AskTarget,
  agentName,
  type ClaudeState,
  type Turn,
} from '../shared/claude.ts';
import type { QuestionAnswer } from '../shared/question.ts';
import { clip } from '../shared/text.ts';
import { approvalFor, besideNote, longDetailNote, runGrantNote, runGrantTitle } from './approvalDetail.ts';
import { boldRuns } from './boldRuns.ts';
import { costLine, costTitle, ranLine } from './costLine.ts';
import { QuestionCard } from './QuestionCard.tsx';
import { QueueSection } from './QueueSection.tsx';
import { hasStarted } from './queueView.ts';
import { RunPicker } from './RunPicker.tsx';
import { RunsStrip } from './RunsStrip.tsx';
import { runRows } from './runsView.ts';
import { isSendKey } from './sendKey.ts';
import { useFollowLog } from './useFollowLog.ts';
import './Claude.css';

interface Props extends ClaudeState {
  error: string | null;
  working: boolean;
  /** What each run and session says it's doing. */
  sayings: AgentSaying[];
  /** What's selected, which a message here is about. */
  target: AskTarget | null;
  onAsk: (request: AskRequest) => Promise<boolean>;
  onApprove: (id: string, allow: boolean, forRun?: boolean) => void;
  /** One turn, or everything with no id. */
  onStop: (id?: string) => void;
  onAnswer: (id: string, answers: QuestionAnswer[]) => void;
  onReword: (id: string, prompt: string) => Promise<boolean>;
  onUnqueue: (id: string) => void;
  onClear: () => void;
  onChoose: (id: string) => void;
}

const STATUS_NOTE: Partial<Record<Turn['status'], string>> = {
  running: 'Working…',
  stopped: 'Stopped',
};

/** What adding to the queue does, since what's asked can start at once beside a run about something else. */
const QUEUE_TITLE = 'It starts when nothing going is in its way: at once, or when a request ahead of it is done';

/** Why "New conversation" can't be pressed, if it can't. */
const clearWhy = (turns: number, working: boolean) =>
  working ? 'Stop the request first' : turns ? undefined : 'There is no conversation yet';

/** Claude's **bold**, the one bit of Markdown it reliably uses. The rest stays as written. */
function Marked({ text }: { text: string }) {
  return boldRuns(text).map((run, i) =>
    // Runs of one fixed text: a position is a stable key.
    // biome-ignore lint/suspicious/noArrayIndexKey: see above
    run.bold ? <strong key={i}>{run.text}</strong> : <span key={i}>{run.text}</span>,
  );
}

function TurnView({ turn }: { turn: Turn }) {
  const note = STATUS_NOTE[turn.status];
  const ran = ranLine(turn.ran);
  return (
    <li className="claude-turn" data-turn={turn.id}>
      <div className="claude-asked">
        {turn.about && <span className="claude-about">{turn.about}</span>}
        {turn.prompt}
      </div>
      {turn.beside && <p className="claude-note">Started beside another run, without the earlier conversation</p>}
      {turn.parts.map((part, i) => (
        // Parts only ever grow at the end, so a position is a stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <p key={i} className={part.kind === 'tool' ? 'claude-tool' : 'claude-text'}>
          {part.kind === 'text' ? <Marked text={part.text} /> : part.text}
        </p>
      ))}
      {note && <p className="claude-note">{note}</p>}
      {turn.error && (
        <p className="claude-error" role="alert">
          {turn.error}
        </p>
      )}
      {turn.cost && (
        <p className="claude-cost" title={costTitle(turn.cost)}>
          {costLine(turn.cost)}
        </p>
      )}
      {turn.cost && ran && <p className="claude-ran">{ran}</p>}
    </li>
  );
}

/** More than this of a request is cut, with the rest in the title: the line only has to say which one it is. */
const ASKED_FOR = 100;

function ApprovalCard({
  approval,
  asked,
  beside,
  name,
  onApprove,
}: {
  approval: Approval;
  /** The request it's for, as the person knows it. */
  asked: string | null;
  /** What another run going at the same time means for it. */
  beside: string | null;
  name: string;
  onApprove: Props['onApprove'];
}) {
  const long = longDetailNote(approval.detail);
  return (
    <div className="claude-approval" role="alert">
      {asked && (
        <span className="claude-about" title={asked}>
          {`For: ${clip(asked, ASKED_FOR)}`}
        </span>
      )}
      <p>
        {name} wants to use <strong>{approval.tool}</strong>
      </p>
      <code>{approval.detail}</code>
      {long && <p className="claude-approval-long">{long}</p>}
      {beside && <p className="claude-approval-scope">{beside}</p>}
      {approval.forRun && <p className="claude-approval-scope">{runGrantNote(approval.forRun)}</p>}
      <div className="claude-approval-actions">
        <button type="button" onClick={() => onApprove(approval.id, false)}>
          Don't allow
        </button>
        {approval.forRun && (
          <button
            type="button"
            title={runGrantTitle(approval.forRun)}
            onClick={() => onApprove(approval.id, true, true)}
          >
            Allow for this run
          </button>
        )}
        <button type="button" className="claude-allow" onClick={() => onApprove(approval.id, true)}>
          Allow
        </button>
      </div>
    </div>
  );
}

const OPTION_NAME = /(--[a-z][a-z-]+)/;

/** A message with the command-line options in it kept each on one line, since a narrow panel would break one at its hyphens. */
const unbroken = (text: string) =>
  text.split(OPTION_NAME).map((part, i) =>
    i % 2 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed message
      <span key={i} className="claude-option">
        {part}
      </span>
    ) : (
      part
    ),
  );

/** The conversation with the agent: what it's been asked, what it did, and anything it needs a yes for. */
export function ClaudePanel(props: Props) {
  const { turns, approvals, unavailable, working, target } = props;
  const name = agentName(props);
  const [text, setText] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const last = turns.at(-1);
  // Its words as they arrive, then the line under them saying what it took.
  const lastLines = `${last?.parts.at(-1)?.text.length} ${!!last?.cost}`;
  const follow = useFollowLog(end, `${turns.length} ${approvals.length}`, lastLines);
  const rows = runRows(turns, props.sayings);

  const send = () => {
    const prompt = text.trim();
    if (!prompt) return;
    props.onAsk({ prompt, mode: 'change', ...(target && { target }) }).then((sent) => {
      if (!sent) setText(prompt);
    });
    setText('');
  };

  return (
    <div className="claude-panel">
      <RunsStrip
        rows={rows}
        onShow={(id) => follow.show(list.current?.querySelector(`[data-turn="${CSS.escape(id)}"]`))}
        onStop={props.onStop}
      />
      <div className="claude-log" role="log" aria-label="Conversation">
        {!turns.length && (
          <p className="claude-empty">
            {unavailable
              ? unbroken(unavailable)
              : `Select a screen or an element and ask ${name} to change it, or write here.`}
          </p>
        )}
        <ul ref={list}>
          {turns.filter(hasStarted).map((t) => (
            <TurnView key={t.id} turn={t} />
          ))}
        </ul>
        {approvals.map((a) =>
          a.questions ? (
            <QuestionCard
              key={a.id}
              approval={a}
              questions={a.questions}
              asked={approvalFor(a, turns)}
              name={name}
              onAnswer={props.onAnswer}
              onSkip={(id) => props.onApprove(id, false)}
            />
          ) : (
            <ApprovalCard
              key={a.id}
              approval={a}
              asked={approvalFor(a, turns)}
              beside={besideNote(a, turns)}
              name={name}
              onApprove={props.onApprove}
            />
          ),
        )}
        {/* With a conversation shown, this is what says why there's no box to write in. */}
        {!!turns.length && unavailable && <p className="claude-note">{unbroken(unavailable)}</p>}
        {props.notice && <p className="claude-note">{props.notice}</p>}
        {props.error && (
          <p className="claude-error" role="alert">
            {props.error}
          </p>
        )}
        <div ref={end} />
      </div>
      <QueueSection
        turns={turns}
        onReword={props.onReword}
        onRemove={props.onUnqueue}
        onKeep={(kept) => setText((t) => [t, kept].filter(Boolean).join('\n'))}
      />
      {(!unavailable || props.agents.length > 1) && (
        <ClaudeCompose
          name={name}
          target={target}
          text={text}
          setText={setText}
          onSend={send}
          turnCount={turns.length}
          working={working}
          onClear={props.onClear}
          onStop={() => props.onStop()}
          stopLabel={rows.length ? 'Stop all' : 'Stop'}
          closed={!!unavailable}
          picker={
            // An agent that can't run keeps the button, to switch back with.
            (props.agents.length > 1 || props.agent === 'claude') && (
              <RunPicker
                agent={{ id: props.agent, name }}
                agents={props.agents}
                working={working}
                onChoose={props.onChoose}
              />
            )
          }
        />
      )}
    </div>
  );
}

/** The message box under the conversation, with what to do about it: send, stop, or start over. */
function ClaudeCompose(p: {
  name: string;
  target: AskTarget | null;
  text: string;
  setText: (text: string) => void;
  onSend: () => void;
  turnCount: number;
  working: boolean;
  onClear: () => void;
  onStop: () => void;
  /** With several going it says it stops them all. */
  stopLabel: string;
  /** The agent can't run: there's no box to write in, only the button to choose another. */
  closed: boolean;
  picker: ReactNode;
}) {
  const { name, target, text, working } = p;
  // Each part keeps its place when the others go, so the menu stays open as the agent changes.
  return (
    <div className="claude-compose">
      {!p.closed && target && (
        <span className="claude-about">Asking about {target.element?.selector ?? target.name}</span>
      )}
      {!p.closed && (
        <textarea
          rows={2}
          aria-label={`Message ${name}`}
          placeholder={`Message ${name}…`}
          value={text}
          onChange={(e) => p.setText(e.target.value)}
          onKeyDown={(e) => {
            if (isSendKey(e)) {
              e.preventDefault();
              p.onSend();
            }
          }}
        />
      )}
      {p.picker}
      {!p.closed && (
        <div className="claude-compose-actions">
          <button
            type="button"
            className="link-btn"
            disabled={!p.turnCount || working}
            title={clearWhy(p.turnCount, working)}
            onClick={p.onClear}
          >
            New conversation
          </button>
          {working && (
            <button type="button" className="claude-stop" onClick={p.onStop}>
              {p.stopLabel}
            </button>
          )}
          <button
            type="button"
            className="claude-allow"
            disabled={!text.trim()}
            title={working ? QUEUE_TITLE : undefined}
            onClick={p.onSend}
          >
            {working ? 'Add to queue' : 'Send'}
          </button>
        </div>
      )}
    </div>
  );
}
