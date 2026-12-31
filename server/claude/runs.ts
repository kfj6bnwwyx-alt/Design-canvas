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
  type WaitReason,
} from '../../src/shared/claude.ts';
import type { OptionComponent } from '../../src/shared/componentOptions.ts';
import type { Edit } from '../../src/shared/edit.ts';
import type { RunCost, RunTokens } from '../../src/shared/runCost.ts';
import { CLAUDE } from '../activity.ts';
import { claudeAgent } from '../agents/claude.ts';
import type { Agent, RunEvent } from '../agents/types.ts';
import type { ClosedPorts } from '../canvas/ownPorts.ts';
import { runTaker, type Taker } from '../editTakes.ts';
import { warnIfFailed } from '../warn.ts';
import { Approvals, type RunApprovals } from './approvals.ts';
import { Broadcast } from './broadcast.ts';
import { ConversationFile } from './conversation.ts';
import { type DenyRules, denyNotice, NO_RULES, personalDenyRules } from './denyRules.ts';
import { type Look, lookIn, refusedLine } from './lookOnly.ts';
import type { RunEnd } from './process.ts';
import { isOwnWords, RunQueue } from './queue.ts';
import { type Lane, nextToStart, whyWaiting } from './runLanes.ts';
import { type Running, RunningRuns } from './running.ts';
import { RUN_QUERY } from './runQuery.ts';
import { type Scope, scopeOf } from './runScope.ts';
import { describeTool } from './stream.ts';
import {
  ended,
  fromReply,
  isRunning,
  isWaiting,
  newTurn,
  ranWith,
  type ToolsUnderway,
  withChange,
  withLine,
  withRefused,
  withSaid,
  withTurn,
} from './turns.ts';

interface RunsOptions {
  root: string;
  /** The `claude` command. */
  bin: string;
  /** Where its MCP config points, known once the canvas is listening. */
  mcpUrl: () => string;
  /** The canvas's own ports, closed to every run (runNetwork.ts). */
  ownPorts?: () => ClosedPorts;
  /** What a run about to start marks its MCP requests with, never given twice. */
  newToken?: () => string;
  /** What the project leaves out of what it is told of a page. */
  leaveOut?: () => readonly string[];
  /** Why nothing can run on this canvas at all, if so. */
  disabled?: string;
  /** The host of the deployed site the screens show, where Claude works on its source here. */
  deployedTo?: string;
  /** The other agents on this machine, which the person can choose instead of Claude. */
  others?: Agent[];
  /** The one to use, whatever was used last. */
  agent?: AgentId;
  /** How many of Claude's runs may go at once; one unless it says. Another agent's never go beside anything. */
  atOnce?: number;
  onState: (state: ClaudeState) => void;
  /** What a run is doing, by whose run it is: its taker's id, as over MCP. */
  setStatus: (asker: string, status: AgentStatus | null) => void;
}

type ToolInput = Record<string, unknown>;

/** What a caller over MCP that gave a run's token may act as. */
export interface RunAccess {
  taker: Taker;
  /** Where it asks the person; missing once it was stopped, though its process hasn't gone yet. */
  approvals?: RunApprovals;
  /** Makes a file the canvas would write for it its own; false when the other run going has it (fileClaims.ts). */
  claim: (file: string) => boolean;
  /** Set when it was asked only to look: the canvas serves it only what reads and answers. */
  look?: Look;
}

/** For a change to a request in the queue that isn't there any more. */
const NOT_WAITING = 'That request isn’t waiting any more: it has started, or was removed.';

/** How a run starts: what it's about, whether another was going, whether it's only to look, and when. */
type Start = Pick<Running, 'scope' | 'beside' | 'at' | 'look'>;

/**
 * Whether a run is no part of the conversation, neither carrying it on nor carried on from: one beside another, and one
 * that only looks, or what an outsider wrote would be there for the person's next request, which may do everything.
 */
const isApart = ({ beside, look }: Start): boolean => beside || !!look;

const costOf = ({ at }: Pick<Running, 'at'>, tokens?: RunTokens): RunCost => ({
  ms: Math.round(performance.now() - at),
  ...(tokens && { tokens }),
});

/**
 * An agent working for the person at the board, Claude unless they choose another: one conversation, one request at a
 * time, each a run carrying on the last. With `atOnce` two of Claude's may go together, about different things
 * (runLanes.ts): the one that starts beside another starts fresh, since two can't carry on the same conversation.
 */
export class ClaudeRuns {
  readonly approvals: Approvals;
  private readonly saved: ConversationFile;
  private readonly broadcast: Broadcast;
  private readonly queue: RunQueue;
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
  private readonly running = new RunningRuns();
  private readonly agents: Agent[];
  private agent: Agent;
  private seq = 0;
  /** Hears the key of a keyed request once no run is working on it, and which run was. */
  private ended: (key: string, run: Taker) => void = () => {};
  private runEnded: (run: Taker) => void = () => {};
  /** Says why a keyed request mustn't start, if so. */
  private starting: (key: string, run: Taker) => string | undefined = () => undefined;
  /** The sent edits a run on them would be given now. */
  private editsWaiting: () => Edit[] = () => [];

  constructor(private readonly o: RunsOptions) {
    this.queue = new RunQueue(o.leaveOut);
    this.unavailable = o.disabled ?? null;
    this.agents = [claudeAgent(o.bin), ...(o.others ?? [])];
    [this.agent] = this.agents;
    this.broadcast = new Broadcast(() => o.onState(this.state()));
    this.approvals = new Approvals(
      o.root,
      () => this.broadcast.now(),
      undefined,
      () => this.sandboxed,
      () => this.sandboxed || this.agent.id === 'codex',
      o.ownPorts,
    );
    this.approvals.onRefused((turn, refused) => {
      this.update(turn, withRefused(refused));
      this.broadcast.soon();
    });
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
    this.noSandbox = this.unavailable ? null : await this.agent.caveat(this.o.root);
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

  /**
   * Who a caller is that can only say it's "the run" (`RUN_QUERY`): the one in progress. That's an agent other than
   * Claude, which never has two going (`limit`), so with two there it's nobody.
   */
  readonly taker = (): Taker | undefined => {
    const only = this.running.only();
    return only && runTaker(only.id);
  };

  /** Whether this run's process is still there. */
  readonly isGoing = (run: Taker): boolean => this.running.list().some((r) => runTaker(r.id).id === run.id);

  /** What a run is only to look at, for an agent that can only say it's "the run" (`taker`). */
  readonly lookOf = (run: Taker): Look | undefined =>
    this.running.list().find((r) => runTaker(r.id).id === run.id)?.look;

  /** The component a run was asked for options of, which is what the options it draws are of. */
  readonly componentOf = (run: Taker): OptionComponent | undefined => {
    const its = this.running.list().find((r) => runTaker(r.id).id === run.id);
    const asked = its && this.queue.requestFor(its.id);
    return asked?.component && !asked.pick ? { id: asked.component.id, name: asked.component.name } : undefined;
  };

  /** The run whose MCP requests carry this token, while its process is there; undefined for any other. */
  readonly byToken = (token: string): RunAccess | undefined => {
    const its = this.running.byToken(token);
    if (!its) return undefined;
    const going = isRunning(this.turns, its.id);
    const claim = (file: string) => this.approvals.claim(its.id, file);
    const { look } = its;
    return { taker: runTaker(its.id), claim, ...(look && { look }), ...(going && { approvals: its.approvals }) };
  };

  /** Where to look up which sent edits are waiting, which says what a request to apply them is about. */
  onEditsWaiting(waiting: () => Edit[]): void {
    this.editsWaiting = waiting;
  }

  /** Hear a keyed request about to start, and say why it mustn't, if something else is working on it. */
  onRequestStarting(claim: (key: string, run: Taker) => string | undefined): void {
    this.starting = claim;
  }

  /** Hear when a request asked for with a key is over, however it ended. */
  onRequestEnded(hear: (key: string, run: Taker) => void): void {
    this.ended = hear;
  }

  /** Whether anything asked for from the board is going or about to, or was stopped and its process hasn't gone yet. */
  isWorking(): boolean {
    return this.workingOn() !== undefined;
  }

  /** The first of those, by its turn. */
  workingOn(): string | undefined {
    return (this.running.list()[0] ?? this.turns.find(isOpenTurn))?.id;
  }

  state(): ClaudeState {
    const notice = [this.notice, this.noSandbox, denyNotice(this.denyCount)].filter(Boolean).join(' ') || null;
    return {
      unavailable: this.unavailable,
      turns: this.turnsShown(),
      approvals: this.approvals.list(),
      notice,
      agent: this.agent.id,
      agents: this.agents.map(({ id, name }) => ({ id, name })),
    };
  }

  /**
   * Each waiting turn says why where more than one may run (where only one may, there's only one reason), and whether
   * its words can still be changed.
   */
  private turnsShown(): Turn[] {
    if (!this.turns.some(isWaiting)) return this.turns;
    const why =
      this.limit() > 1 ? whyWaiting(this.queued(), this.running.list(), this.limit()) : new Map<string, WaitReason>();
    return this.turns.map((t) => {
      if (!isWaiting(t)) return t;
      const waits = why.get(t.id);
      const editable = isOwnWords(this.queue.requestFor(t.id));
      return { ...t, ...(waits && { waits }), ...(editable && { editable }) };
    });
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

  /** Queue a request, which starts straight away if nothing's in its way. Returns why not, or null. */
  ask(request: AskRequest, once?: string): string | null {
    if (this.unavailable) return this.unavailable;
    const waiting = once && this.queue.waiting(once);
    if (waiting) return this.askedAgain(waiting, request);
    const id = `r${Date.now().toString(36)}${++this.seq}`;
    this.queue.add(id, request, once);
    this.turns = withTurn(this.turns, newTurn(id, request));
    this.startNext();
    this.broadcast.now();
    return null;
  }

  /** Whether a request with this key waits or runs. */
  isOn(once: string): boolean {
    return this.queue.has(once);
  }

  /**
   * Asked for again while it waits, it's still one request, as it's asked now: a thread that was only to be looked at
   * has the person's own words by the time they ask there, and those are what's run.
   */
  private askedAgain(id: string, request: AskRequest): null {
    this.queue.change(id, () => request);
    this.update(id, () => newTurn(id, request));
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
    for (let next = this.next(); next; next = this.next()) this.begin(next);
  }

  /** Only Claude's own runs go together: nothing is known of how another agent's would. */
  private limit(): number {
    return this.agent.id === 'claude' ? (this.o.atOnce ?? 1) : 1;
  }

  /** The turn to start now, if one can. */
  private next(): Turn | undefined {
    const running = this.running.list();
    // One that was stopped is waited for: started beside it, the next would lose the conversation to a run that's over.
    if (running.some((r) => !isRunning(this.turns, r.id))) return undefined;
    const id = nextToStart(this.queued(), running, this.limit());
    return this.turns.find((t) => t.id === id);
  }

  private queued(): Lane[] {
    return this.turns.filter(isWaiting).map(({ id }) => ({ id, scope: this.scopeNow(id) }));
  }

  private scopeNow = (id: string): Scope => scopeOf(this.queue.requestFor(id), this.editsWaiting());

  private begin(turn: Turn) {
    const beside = this.running.size > 0;
    const look = lookIn(this.queue.requestFor(turn.id));
    const start: Start = { scope: this.scopeNow(turn.id), beside, at: performance.now(), ...(look && { look }) };
    this.queue.started(turn.id);
    this.update(turn.id, (t) => ({ ...t, status: 'running' }));
    const key = this.queue.keyOf(turn.id);
    const held = key === undefined ? undefined : this.starting(key, runTaker(turn.id));
    if (held) return this.notStarted(turn.id, held);
    if (start.beside) this.update(turn.id, (t) => ({ ...t, beside: true }));
    this.run(turn, start, isApart(start) ? undefined : this.sessionId);
  }

  private run(turn: Turn, start: Start, resume?: string) {
    this.say(turn.id, { text: 'Working on it', ...(turn.page && { page: turn.page }) });
    const token = this.o.newToken?.() ?? randomUUID();
    const choice = this.choiceFor(turn.id);
    if (choice?.effort) this.update(turn.id, ranWith({ effort: choice.effort }));
    let said = false;
    const underway: ToolsUnderway = new Map();
    const refused =
      start.look && ((tool: string, input: ToolInput) => this.listRefused(turn.id, underway, tool, input));
    const approvals = this.approvals.of(turn.id, this.denyRules(), refused);
    const run = this.agent.start(
      {
        root: this.o.root,
        // Claude says it's a run in a header; another agent can only be given it in the address.
        mcpUrl: this.agent.id === 'claude' ? this.o.mcpUrl() : `${this.o.mcpUrl()}?${RUN_QUERY}`,
        token,
        sessionId: resume,
        deployedTo: this.o.deployedTo,
        closedPorts: this.o.ownPorts?.() ?? [],
        prompt: this.queue.promptFor(turn.id) ?? turn.prompt,
        ...(choice && { choice }),
        ...(start.look && { look: true }),
        approvals,
      },
      {
        onEvent: (event) => {
          said = this.take(turn, start, event, underway) || said;
        },
        onEnd: (end) => {
          if (resume && !said && !end.ok && this.conversationGone(turn.id, end)) this.startOver(turn, start);
          else this.finish(turn.id, end.ok ? 'done' : 'failed', end.detail, costOf(start, end.tokens));
        },
      },
    );
    this.running.add({ id: turn.id, ...start, run, token, approvals });
  }

  /** What a run that only looks was refused goes in its conversation, since no card says so: once, not as a failure too. */
  private listRefused(id: string, underway: ToolsUnderway, tool: string, input: ToolInput) {
    const what = describeTool(tool, input) ?? tool;
    for (const [call, line] of underway) if (line === what) underway.delete(call);
    this.update(id, withLine(refusedLine(what)));
    this.broadcast.soon();
  }

  /** The model and effort chosen for it: Claude's names, so no other agent is given them. */
  private choiceFor(id: string) {
    return this.agent.id === 'claude' ? this.queue.requestFor(id)?.run : undefined;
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
  private startOver(turn: Turn, start: Start) {
    this.sessionId = undefined;
    this.run(turn, start);
  }

  /** One event from a run. Returns whether it produced anything the person sees. */
  private take(turn: Turn, start: Start, event: RunEvent, underway: ToolsUnderway): boolean {
    // A run on its way out after being stopped has nothing more to add, least of all to a new conversation.
    if (!isRunning(this.turns, turn.id)) return false;
    if (event.type === 'session') {
      if (event.model) this.update(turn.id, ranWith({ model: event.model }));
      if (isApart(start)) return false;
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

  private finish(id: string, status: TurnStatus, detail: string, cost?: RunCost) {
    this.running.delete(id);
    this.runEnded(runTaker(id));
    const key = this.queue.finished(id);
    if (key) this.ended(key, runTaker(id));
    this.approvals.endRun(id, 'The run ended.');
    this.approvals.release(id);
    this.update(id, (t) => ended(t, status, detail, cost));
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

  /** The person's answers to what a run asked. Whether they were taken; what was said is kept in its turn. */
  answerQuestion(id: string, answers: unknown): boolean {
    const taken = this.approvals.answerQuestion(id, answers);
    for (const { question, answer } of taken?.answered ?? [])
      this.update(taken?.turn ?? '', withLine(`Asked: ${question}\nYou answered: ${answer}`));
    return taken !== null;
  }

  private isWaiting(id: string): boolean {
    return this.turns.some((t) => t.id === id && isWaiting(t));
  }

  /** Take a waiting request off the queue, as if never asked. Returns why not, or null: one that started isn't stopped. */
  remove(id: string): string | null {
    if (!this.isWaiting(id)) return NOT_WAITING;
    this.stopTurn(id);
    this.turns = this.turns.filter((t) => t.id !== id);
    // What waited behind it may have nothing in its way now.
    this.startNext();
    this.broadcast.now();
    return null;
  }

  /** Change what a waiting request asks, where that's the person's own words. Returns why not, or null. */
  reword(id: string, prompt: string): string | null {
    if (!this.isWaiting(id)) return NOT_WAITING;
    if (!isOwnWords(this.queue.requestFor(id))) return "That request isn't in your own words, so it can't be changed.";
    this.queue.change(id, (request) => ({ ...request, prompt }));
    this.update(id, (t) => ({ ...t, prompt }));
    this.broadcast.now();
    return null;
  }

  private stopTurn(id: string) {
    const its = this.running.get(id);
    // Stopped, it never says what tokens it took.
    this.update(id, (t) => ({ ...t, status: 'stopped', ...(its && { cost: costOf(its) }) }));
    const key = this.queue.finished(id);
    if (key) this.ended(key, runTaker(id));
    if (!its) return;
    this.approvals.endRun(id, 'The person stopped this run.');
    its.run.stop();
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
    this.running.killAll();
  }
}
