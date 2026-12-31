import { type ReactNode, useRef } from 'react';
import type { AgentSaying } from '../shared/agentStatus.ts';
import {
  type Approval,
  type AskRequest,
  type AskTarget,
  agentName,
  type ClaudeState,
  NETWORK_TOOL,
  type Turn,
  type TurnPart,
} from '../shared/claude.ts';
import type { QuestionAnswer } from '../shared/question.ts';
import { clip } from '../shared/text.ts';
import { approvalFor, besideNote, longDetailNote, runGrantNote, runGrantTitle } from './approvalDetail.ts';
import { boldRuns } from './boldRuns.ts';
import { claudeDraft, useKeptText } from './claudeDraft.ts';
import { costLine, costTitle, ranLine } from './costLine.ts';
import { PartBoundary } from './PartBoundary.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { QueueSection } from './QueueSection.tsx';
import { hasStarted } from './queueView.ts';
import { RefusedCommand } from './RefusedCommand.tsx';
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
  /** What shows in place of the conversation, which stays as it was behind it. */
  over?: ReactNode;
  /** What goes between the queue and the message box. */
  beforeMessage?: ReactNode;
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

/** Why a run that was asked only to look does nothing else, over what it says. */
function LookingOnly() {
  return (
    <p className="claude-note claude-look">
      <strong>Looking only</strong> The last comment is from outside, so this can read and suggest, not change anything.
    </p>
  );
}

function PartView({ part, name }: { part: TurnPart; name: string }) {
  if (part.kind === 'refused') return <RefusedCommand part={part} name={name} />;
  if (part.kind === 'tool') return <p className="claude-tool">{part.text}</p>;
  return (
    <p className="claude-text">
      <Marked text={part.text} />
    </p>
  );
}

function TurnView({ turn, name }: { turn: Turn; name: string }) {
  const note = STATUS_NOTE[turn.status];
  const ran = ranLine(turn.ran);
  return (
    <li className="claude-turn" data-turn={turn.id}>
      <div className="claude-asked">
        {turn.about && <span className="claude-about">{turn.about}</span>}
        {turn.prompt}
      </div>
      {turn.look && <LookingOnly />}
      {turn.beside && <p className="claude-note">Started beside another run, without the earlier conversation</p>}
      {turn.parts.map((part, i) => (
        // Parts only ever grow at the end, so a position is a stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <PartView key={i} part={part} name={name} />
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

/** What the canvas has to say of a request, then why the agent says it wants it, as its own words and nobody else's. */
function CardLines({ approval: { notes = [], says }, name }: { approval: Approval; name: string }) {
  return (
    <>
      {notes.map(({ text, value }) => (
        <p key={text} className="claude-approval-note">
          {text}
          {value !== undefined && (
            <>
              {' '}
              <code>{value}</code>
            </>
          )}
        </p>
      ))}
      {says && (
        <p className="claude-approval-says">
          {name} says: <q>{says}</q>
        </p>
      )}
    </>
  );
}

/** What it wants. One command asks for the network, and a yes lets them all connect there, so that is what's said. */
function CardTitle({ tool, name }: { tool: string; name: string }) {
  if (tool !== NETWORK_TOOL)
    return (
      <p>
        {name} wants to use <strong>{tool}</strong>
      </p>
    );
  return (
    <p>
      {name} wants every command of this run to <strong>connect to a host</strong>
    </p>
  );
}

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
      <CardTitle tool={approval.tool} name={name} />
      <code>{approval.detail}</code>
      {long && <p className="claude-approval-long">{long}</p>}
      <CardLines approval={approval} name={name} />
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

/** A turn that can't be drawn is one row saying so, among the others. */
const asRow = (words: ReactNode) => <li className="claude-turn">{words}</li>;

/** A yes waiting, or a question: a card that fails leaves the rest of the conversation, the queue and Stop. */
function Waiting({ approval: a, name, ...props }: { approval: Approval; name: string } & Props) {
  const asked = approvalFor(a, props.turns);
  if (!a.questions) {
    const beside = besideNote(a, props.turns);
    return <ApprovalCard approval={a} asked={asked} beside={beside} name={name} onApprove={props.onApprove} />;
  }
  return (
    <QuestionCard
      approval={a}
      questions={a.questions}
      asked={asked}
      name={name}
      onAnswer={props.onAnswer}
      onSkip={(id) => props.onApprove(id, false)}
    />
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
  const [text, setText] = useKeptText(claudeDraft);
  const list = useRef<HTMLUListElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const last = turns.at(-1);
  // Its words as they arrive, then the line under them saying what it took.
  const lastLines = `${last?.parts.at(-1)?.text.length} ${!!last?.cost}`;
  const follow = useFollowLog(log, end, `${turns.length} ${approvals.length} ${props.error ?? ''}`, lastLines);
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
      <div hidden={!!props.over}>
        <PartBoundary name="The list of runs" resetKey={turns}>
          <RunsStrip
            rows={rows}
            onShow={(id) => follow.show(list.current?.querySelector(`[data-turn="${CSS.escape(id)}"]`))}
            onStop={props.onStop}
          />
        </PartBoundary>
      </div>
      {props.over}
      <div ref={log} className="claude-log" role="log" aria-label="Conversation" hidden={!!props.over}>
        {!turns.length && (
          <p className="claude-empty">
            {unavailable
              ? unbroken(unavailable)
              : `Select a screen or an element and ask ${name} to change it, or write here.`}
          </p>
        )}
        <ul ref={list}>
          {turns.filter(hasStarted).map((t) => (
            <PartBoundary key={t.id} name="This request" resetKey={t} wrap={asRow}>
              <TurnView turn={t} name={name} />
            </PartBoundary>
          ))}
        </ul>
        {approvals.map((a) => (
          <PartBoundary key={a.id} name="This request for a yes" resetKey={a}>
            <Waiting {...props} approval={a} name={name} />
          </PartBoundary>
        ))}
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
      <PartBoundary name="The queue" resetKey={turns}>
        <QueueSection
          turns={turns}
          onReword={props.onReword}
          onRemove={props.onUnqueue}
          onKeep={(kept) => setText((t) => [t, kept].filter(Boolean).join('\n'))}
        />
      </PartBoundary>
      {props.beforeMessage}
      {!unavailable && (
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
}) {
  const { name, target, text, working } = p;
  return (
    <div className="claude-compose">
      {target && <span className="claude-about">Asking about {target.element?.selector ?? target.name}</span>}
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
    </div>
  );
}
