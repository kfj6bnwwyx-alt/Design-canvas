import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import type { AskRequest, ClaudeState, Turn, TurnStatus } from '../../src/shared/claude.ts';
import { warnIfFailed } from '../warn.ts';
import { Approvals } from './approvals.ts';
import { Broadcast } from './broadcast.ts';
import { claudeArgs, claudeEnv } from './command.ts';
import { ConversationFile } from './conversation.ts';
import { whyNoSandbox, whyNotInstalled } from './installed.ts';
import { ClaudeProcess, type RunEnd } from './process.ts';
import { buildPrompt } from './prompt.ts';
import { RunQueue } from './queue.ts';
import type { StreamEvent } from './stream.ts';
import {
  ended,
  fromReply,
  isRunning,
  newTurn,
  nextQueued,
  type ToolsUnderway,
  withChange,
  withOpenStopped,
  withTurn,
} from './turns.ts';

export interface RunsOptions {
  root: string;
  /** The `claude` command. */
  bin: string;
  /** Where its MCP config points, known once the canvas is listening. */
  mcpUrl: () => string;
  token: string;
  /** Why Claude can't run on this canvas at all, if so. */
  disabled?: string;
  onState: (state: ClaudeState) => void;
  setStatus: (status: AgentStatus | null) => void;
}

/**
 * Claude working for the person at the board: one conversation, one request at a time, each a run of `claude -p`
 * carrying on the last.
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
  private current: ClaudeProcess | null = null;
  private seq = 0;
  /** Hears the key of a keyed request once no run is working on it. */
  private ended: (key: string) => void = () => {};

  constructor(private readonly o: RunsOptions) {
    this.unavailable = o.disabled ?? null;
    this.broadcast = new Broadcast(() => o.onState(this.state()));
    this.approvals = new Approvals(o.root, () => this.broadcast.now());
    this.saved = new ConversationFile(o.root);
  }

  async load(): Promise<void> {
    const { conversation, notice } = await this.saved.load();
    this.turns = conversation.turns;
    this.sessionId = conversation.sessionId;
    this.notice = notice;
    if (!this.unavailable) this.unavailable = await whyNotInstalled(this.o.bin);
    if (!this.unavailable) this.noSandbox = await whyNoSandbox();
  }

  /** Hear when a request asked for with a key is over, however it ended. */
  onRequestEnded(hear: (key: string) => void): void {
    this.ended = hear;
  }

  state(): ClaudeState {
    const notice = [this.notice, this.noSandbox].filter(Boolean).join(' ') || null;
    return { unavailable: this.unavailable, turns: this.turns, approvals: this.approvals.list(), notice };
  }

  /** Nothing's lost if a save fails but the next one to work has all of it. */
  private save() {
    this.saved.save({ sessionId: this.sessionId, turns: this.turns }).catch(warnIfFailed('saving the conversation'));
  }

  /** Queue a request, which starts straight away if nothing's running. Returns why not, or null. */
  ask(request: AskRequest, once?: string): string | null {
    if (this.unavailable) return this.unavailable;
    if (once && this.queue.isQueued(once)) return null;
    const id = `r${Date.now().toString(36)}${++this.seq}`;
    this.queue.add(id, buildPrompt(request), once);
    this.turns = withTurn(this.turns, newTurn(id, request));
    this.startNext();
    this.broadcast.now();
    return null;
  }

  private update(id: string, change: (t: Turn) => Turn) {
    this.turns = withChange(this.turns, id, change);
  }

  private startNext() {
    if (this.current) return;
    const next = nextQueued(this.turns);
    if (next) this.run(next);
  }

  private run(turn: Turn, resume = this.sessionId) {
    this.queue.started(turn.id);
    this.update(turn.id, (t) => ({ ...t, status: 'running' }));
    this.o.setStatus({ text: 'Working on it', ...(turn.page && { page: turn.page }) });
    let said = false;
    const underway: ToolsUnderway = new Map();
    this.current = new ClaudeProcess(
      {
        bin: this.o.bin,
        args: claudeArgs({ root: this.o.root, mcpUrl: this.o.mcpUrl(), token: this.o.token, sessionId: resume }),
        cwd: this.o.root,
        env: claudeEnv(process.env),
        prompt: this.queue.promptFor(turn.id) ?? turn.prompt,
      },
      (event) => {
        said = this.take(turn, event, underway) || said;
      },
      (end) => {
        if (resume && !said && !end.ok && this.conversationGone(turn.id, end)) this.startOver(turn);
        else this.finish(turn.id, end.ok ? 'done' : 'failed', end.detail);
      },
    );
  }

  /** The conversation it was asked to carry on no longer exists. */
  private conversationGone(id: string, { detail, stderr }: RunEnd) {
    return isRunning(this.turns, id) && /no conversation found/i.test(`${stderr} ${detail}`);
  }

  /** Better a new conversation than failing every request from here on. */
  private startOver(turn: Turn) {
    this.sessionId = undefined;
    this.run(turn, undefined);
  }

  /** One event from a run. Returns whether it produced anything the person sees. */
  private take(turn: Turn, event: Exclude<StreamEvent, { type: 'result' }>, underway: ToolsUnderway): boolean {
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
    if (reply.status) this.o.setStatus({ text: reply.status, ...(turn.page && { page: turn.page }) });
    this.broadcast.soon();
    return true;
  }

  private finish(id: string, status: TurnStatus, detail: string) {
    this.current = null;
    const key = this.queue.finished(id);
    if (key) this.ended(key);
    this.approvals.denyAll('The run ended.');
    this.update(id, (t) => ended(t, status, detail));
    this.o.setStatus(null);
    this.save();
    this.startNext();
    this.broadcast.now();
  }

  /** Stop the run in progress, and whatever's waiting behind it. */
  stop(): void {
    this.turns = withOpenStopped(this.turns);
    for (const key of this.queue.clear()) this.ended(key);
    this.approvals.denyAll('The person stopped this run.');
    this.current?.stop();
    this.broadcast.now();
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
    this.current?.kill();
  }
}
