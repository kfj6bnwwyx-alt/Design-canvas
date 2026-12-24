import { randomUUID } from 'node:crypto';
import type { Actor } from '../../src/shared/activity.ts';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import {
  type AgentId,
  type AskRequest,
  type ClaudeState,
  isOpenTurn,
  type Turn,
  type TurnStatus,
} from '../../src/shared/claude.ts';
import { CLAUDE } from '../activity.ts';
import { claudeAgent } from '../agents/claude.ts';
import type { Agent, AgentRun, RunEvent } from '../agents/types.ts';
import { runTaker, type Taker } from '../editTakes.ts';
import { warnIfFailed } from '../warn.ts';
import { Approvals, type RunApprovals } from './approvals.ts';
import { Broadcast } from './broadcast.ts';
import { ConversationFile } from './conversation.ts';
import { type DenyRules, denyNotice, NO_RULES, personalDenyRules } from './denyRules.ts';
import type { RunEnd } from './process.ts';
import { buildPrompt } from './prompt.ts';
import { RunQueue } from './queue.ts';
import { RUN_QUERY } from './runQuery.ts';
import {
  ended,
  fromReply,
  isRunning,
  newTurn,
  nextQueued,
  type ToolsUnderway,
  withChange,
  withSaid,
  withTurn,
} from './turns.ts';

interface RunsOptions {
  root: string;
  /** The `claude` command. */
  bin: string;
  /** Where its MCP config points, known once the canvas is listening. */
  mcpUrl: () => string;
  /** What a run about to start marks its MCP requests with, never given twice. */
  newToken?: () => string;
  /** Why nothing can run on this canvas at all, if so. */
  disabled?: string;
  /** The other agents on this machine, which the person can choose instead of Claude. */
  others?: Agent[];
  /** The one to use, whatever was used last. */
  agent?: AgentId;
  onState: (state: ClaudeState) => void;
  /** What a run is doing, by whose run it is: its taker's id, as over MCP. */
  setStatus: (asker: string, status: AgentStatus | null) => void;
}

/** A run in progress, by the turn it answers. */
interface Running {
  id: string;
  run: AgentRun;
  /** What its MCP requests carry (`RUN_HEADER`): its own, so that one run is never taken for another. */
  token: string;
  approvals: RunApprovals;
}

/** What a caller over MCP that gave a run's token may act as. */
export interface RunAccess {
  taker: Taker;
  /** Where it asks the person; missing once it was stopped, though its process hasn't gone yet. */
  approvals?: RunApprovals;
}

/**
 * An agent working for the person at the board, Claude unless they choose another: one conversation, one request at a
 * time, each a run carrying on the last.
 */
export class ClaudeRuns {
  readonly approvals: Approvals;
  private readonly saved: ConversationFile;
  private readonly broadcast: Broadcast;
  private readonly queue = new RunQueue();
  private turns: Turn[] = [];
  private sessionId: string | undefined;
  private unavailable: string | null;
  private notice: string | null = null;
  /** Commands here run with no sandbox, which holds for as long as the canvas does: unlike `notice`, clearing keeps it. */
  private noSandbox: string | null = null;
  /** Claude's commands are known to run in its sandbox here: false until that's been found out. */
  private sandboxed = false;
  /** How many of the person's own deny rules the last run was held to, or the next will be. */
  private denyCount = 0;
  private current: Running | null = null;
  private readonly agents: Agent[];
  private agent: Agent;
  private seq = 0;
  /** Hears the key of a keyed request once no run is working on it, and which run was. */
  private ended: (key: string, run: Taker) => void = () => {};
  private runEnded: (run: Taker) => void = () => {};
  /** Says why a keyed request mustn't start, if so. */
  private starting: (key: string, run: Taker) => string | undefined = () => undefined;

  constructor(private readonly o: RunsOptions) {
    this.unavailable = o.disabled ?? null;
    this.agents = [claudeAgent(o.bin), ...(o.others ?? [])];
    [this.agent] = this.agents;
    this.broadcast = new Broadcast(() => o.onState(this.state()));
    this.approvals = new Approvals(
      o.root,
      () => this.broadcast.now(),
      undefined,
      () => this.sandboxed,
    );
    this.saved = new ConversationFile(o.root);
  }

  async load(): Promise<void> {
    const { conversation, notice } = await this.saved.load();
    this.turns = conversation.turns;
    this.notice = notice;
    const whose = conversation.agent ?? 'claude';
    const chosen = this.byId(this.o.agent ?? whose);
    if (chosen) this.agent = chosen;
    // A conversation belongs to the agent that had it.
    if (this.agent.id === whose) this.sessionId = conversation.sessionId;
    if (this.o.disabled) return;
    if (!this.o.agent) await this.fallBackIfNeeded();
    await this.checkAgent();
  }

  private byId(id: string | undefined) {
    return this.agents.find((a) => a.id === id);
  }

  /** With nothing asked for by name, one that's installed beats one that isn't. */
  private async fallBackIfNeeded() {
    if (!(await this.agent.whyUnavailable())) return;
    for (const other of this.agents) {
      if (!(await other.whyUnavailable())) {
        this.agent = other;
        this.sessionId = undefined;
        return;
      }
    }
  }

  private async checkAgent() {
    this.unavailable = await this.agent.whyUnavailable();
    this.noSandbox = this.unavailable ? null : await this.agent.caveat();
    this.denyRules();
    this.sandboxed = !this.unavailable && this.noSandbox === null && this.agent.id === 'claude';
  }

  /** The person's own deny rules, read again for each run. They're Claude Code's: another agent has its own. */
  private denyRules(): DenyRules {
    const rules = this.agent.id === 'claude' ? personalDenyRules(this.o.root) : NO_RULES;
    this.denyCount = rules.count;
    return rules;
  }

  /** Who's writing on the board over MCP: the one running, or else Claude, which is what connects from outside. */
  readonly who = (): Actor => {
    const name = this.turns.some(isOpenTurn) ? this.agent.name : CLAUDE.name;
    return { ...CLAUDE, name };
  };

  /** Who a request from the board goes to: the one chosen, or Claude when the person's own session does the work. */
  readonly agentName = (): string => (this.o.disabled ? CLAUDE.name : this.agent.name);

  /** Switch to another agent for what's asked from here on. Returns why not, or null. */
  async choose(id: string): Promise<string | null> {
    if (this.o.disabled) return this.o.disabled;
    const agent = this.byId(id);
    if (!agent) return "That agent isn't available here.";
    if (this.turns.some(isOpenTurn)) return 'Wait for this request to finish, or stop it.';
    if (agent !== this.agent) this.sessionId = undefined;
    this.agent = agent;
    await this.checkAgent();
    this.save();
    this.broadcast.now();
    return null;
  }

  /** Who the run in progress is, to what it takes on the board (editTakes.ts); undefined with none. */
  readonly taker = (): Taker | undefined => (this.current ? runTaker(this.current.id) : undefined);

  /** The run whose MCP requests carry this token, while its process is there; undefined for any other. */
  readonly byToken = (token: string): RunAccess | undefined => {
    const { current } = this;
    if (current?.token !== token) return undefined;
    const going = isRunning(this.turns, current.id);
    return { taker: runTaker(current.id), ...(going && { approvals: current.approvals }) };
  };

  /** Hear a keyed request about to start, and say why it mustn't, if something else is working on it. */
  onRequestStarting(claim: (key: string, run: Taker) => string | undefined): void {
    this.starting = claim;
  }

  /** Hear when a request asked for with a key is over, however it ended. */
  onRequestEnded(hear: (key: string, run: Taker) => void): void {
    this.ended = hear;
  }

  state(): ClaudeState {
    const notice = [this.notice, this.noSandbox, denyNotice(this.denyCount)].filter(Boolean).join(' ') || null;
    return {
      unavailable: this.unavailable,
      turns: this.turns,
      approvals: this.approvals.list(),
      notice,
      agent: this.agent.id,
      agents: this.agents.map(({ id, name }) => ({ id, name })),
    };
  }

  /** Nothing's lost if a save fails but the next one to work has all of it. */
  private save() {
    this.saved
      .save({ agent: this.agent.id, sessionId: this.sessionId, turns: this.turns })
      .catch(warnIfFailed('saving the conversation'));
  }

  /** Hear when a run is over, however it ended, and which. */
  onRunEnded(hear: (run: Taker) => void): void {
    this.runEnded = hear;
  }

  /** Queue a request, which starts straight away if nothing's running. Returns why not, or null. */
  ask(request: AskRequest, once?: string): string | null {
    if (this.unavailable) return this.unavailable;
    const waiting = once && this.queue.waiting(once);
    if (waiting) return this.askedAgain(waiting, request);
    const id = `r${Date.now().toString(36)}${++this.seq}`;
    this.queue.add(id, buildPrompt(request), once);
    this.turns = withTurn(this.turns, newTurn(id, request));
    this.startNext();
    this.broadcast.now();
    return null;
  }

  /** Asked for again while it waits, it's still one request, called what it is by now. */
  private askedAgain(id: string, { title }: AskRequest): null {
    if (title) this.update(id, (t) => ({ ...t, title }));
    this.broadcast.now();
    return null;
  }

  private update(id: string, change: (t: Turn) => Turn) {
    this.turns = withChange(this.turns, id, change);
  }

  private say(id: string, status: AgentStatus | null) {
    this.o.setStatus(runTaker(id).id, status);
  }

  private startNext() {
    if (this.current) return;
    const next = nextQueued(this.turns);
    if (next) this.run(next);
  }

  private run(turn: Turn, resume = this.sessionId) {
    this.queue.started(turn.id);
    this.update(turn.id, (t) => ({ ...t, status: 'running' }));
    const key = this.queue.keyOf(turn.id);
    const held = key === undefined ? undefined : this.starting(key, runTaker(turn.id));
    if (held) return this.notStarted(turn.id, held);
    this.say(turn.id, { text: 'Working on it', ...(turn.page && { page: turn.page }) });
    const token = this.o.newToken?.() ?? randomUUID();
    const approvals = this.approvals.of(turn.id, this.denyRules());
    let said = false;
    const underway: ToolsUnderway = new Map();
    const run = this.agent.start(
      {
        root: this.o.root,
        // Claude says it's a run in a header; another agent can only be given it in the address.
        mcpUrl: this.agent.id === 'claude' ? this.o.mcpUrl() : `${this.o.mcpUrl()}?${RUN_QUERY}`,
        token,
        sessionId: resume,
        prompt: this.queue.promptFor(turn.id) ?? turn.prompt,
        approvals,
      },
      {
        onEvent: (event) => {
          said = this.take(turn, event, underway) || said;
        },
        onEnd: (end) => {
          if (resume && !said && !end.ok && this.conversationGone(turn.id, end)) this.startOver(turn);
          else this.finish(turn.id, end.ok ? 'done' : 'failed', end.detail);
        },
      },
    );
    this.current = { id: turn.id, run, token, approvals };
  }

  /** Over before it began: the panel says why. */
  private notStarted(id: string, why: string) {
    this.update(id, withSaid(why));
    this.finish(id, 'done', '');
  }

  /** The conversation it was asked to carry on no longer exists. */
  private conversationGone(id: string, end: RunEnd) {
    return isRunning(this.turns, id) && this.agent.isSessionGone(end);
  }

  /** Better a new conversation than failing every request from here on. */
  private startOver(turn: Turn) {
    this.sessionId = undefined;
    this.run(turn, undefined);
  }

  /** One event from a run. Returns whether it produced anything the person sees. */
  private take(turn: Turn, event: RunEvent, underway: ToolsUnderway): boolean {
    // A run on its way out after being stopped has nothing more to add, least of all to a new conversation.
    if (!isRunning(this.turns, turn.id)) return false;
    if (event.type === 'session') {
      this.sessionId = event.id;
      this.save();
      return false;
    }
    const reply = fromReply(event, underway);
    if (!reply) return false;
    if (reply.change) this.update(turn.id, reply.change);
    if (reply.status) this.say(turn.id, { text: reply.status, ...(turn.page && { page: turn.page }) });
    this.broadcast.soon();
    return true;
  }

  private finish(id: string, status: TurnStatus, detail: string) {
    this.current = null;
    this.runEnded(runTaker(id));
    const key = this.queue.finished(id);
    if (key) this.ended(key, runTaker(id));
    this.approvals.endRun(id, 'The run ended.');
    this.update(id, (t) => ended(t, status, detail));
    this.say(id, null);
    this.save();
    this.startNext();
    this.broadcast.now();
  }

  /** Stop one turn, running or still waiting, or with no `id` everything. One that's over already is left as it is. */
  stop(id?: string): void {
    const open = this.turns.filter((t) => isOpenTurn(t) && (id === undefined || t.id === id));
    // What's waiting goes first, so a thread asked again isn't given up while the run on it is going.
    for (const turn of open.reverse()) this.stopTurn(turn.id);
    this.broadcast.now();
  }

  private stopTurn(id: string) {
    this.update(id, (t) => ({ ...t, status: 'stopped' }));
    const key = this.queue.finished(id);
    if (key) this.ended(key, runTaker(id));
    if (this.current?.id !== id) return;
    this.approvals.endRun(id, 'The person stopped this run.');
    this.current.run.stop();
  }

  /** Start a new conversation. */
  clear(): void {
    this.stop();
    this.turns = [];
    this.sessionId = undefined;
    this.notice = null;
    this.save();
    this.broadcast.now();
  }

  /** The canvas is closing. */
  close(): void {
    this.broadcast.cancel();
    this.current?.run.kill();
  }
}
