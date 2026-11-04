import { spawn } from 'node:child_process';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import type { AskRequest, ClaudeState, Turn, TurnPart, TurnStatus } from '../../src/shared/claude.ts';
import { Approvals } from './approvals.ts';
import { claudeArgs, claudeEnv } from './command.ts';
import { ConversationFile } from './conversation.ts';
import { ClaudeProcess, type RunEnd } from './process.ts';
import { aboutTarget, buildPrompt } from './prompt.ts';
import { describeTool, type StreamEvent } from './stream.ts';

/** How much of the conversation the panel keeps. */
const MAX_TURNS = 40;
/** Text arrives in small pieces; the shell hears about them at most this often. */
const BROADCAST_EVERY = 80;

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

const NOT_INSTALLED = "Claude Code isn't installed here. Install it and sign in, then restart the canvas.";

/** Whether the command runs at all. */
function commandWorks(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(bin, ['--version'], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}

const isOpen = (t: Turn) => t.status === 'queued' || t.status === 'running';

/** A reply's text arrives in pieces, which join up until something else comes between them. */
function withText(parts: TurnPart[], text: string): TurnPart[] {
  const last = parts.at(-1);
  return last?.kind === 'text'
    ? [...parts.slice(0, -1), { kind: 'text', text: last.text + text }]
    : [...parts, { kind: 'text', text }];
}

/**
 * Claude working for the person at the board: one conversation, one request at a time, each a run of `claude -p`
 * carrying on the last.
 */
export class ClaudeRuns {
  readonly approvals: Approvals;
  private readonly saved: ConversationFile;
  private turns: Turn[] = [];
  private sessionId: string | undefined;
  private unavailable: string | null;
  private notice: string | null = null;
  private current: ClaudeProcess | null = null;
  private seq = 0;
  private broadcastTimer: NodeJS.Timeout | undefined;
  /** Requests that shouldn't be queued twice, by key, while they wait. */
  private readonly queuedOnce = new Map<string, string>();
  /** What each waiting request tells Claude, which is more than the panel shows. */
  private readonly prompts = new Map<string, string>();

  constructor(private readonly o: RunsOptions) {
    this.unavailable = o.disabled ?? null;
    this.approvals = new Approvals(o.root, () => this.broadcast());
    this.saved = new ConversationFile(o.root);
  }

  async load(): Promise<void> {
    const { conversation, notice } = await this.saved.load();
    this.turns = conversation.turns;
    this.sessionId = conversation.sessionId;
    this.notice = notice;
    if (!this.unavailable && !(await commandWorks(this.o.bin))) this.unavailable = NOT_INSTALLED;
  }

  state(): ClaudeState {
    return { unavailable: this.unavailable, turns: this.turns, approvals: this.approvals.list(), notice: this.notice };
  }

  private broadcast() {
    clearTimeout(this.broadcastTimer);
    this.broadcastTimer = undefined;
    this.o.onState(this.state());
  }

  private broadcastSoon() {
    this.broadcastTimer ??= setTimeout(() => this.broadcast(), BROADCAST_EVERY).unref();
  }

  /** Nothing's lost if a save fails but the next one to work has all of it. */
  private save() {
    this.saved.save({ sessionId: this.sessionId, turns: this.turns }).catch(() => {});
  }

  /** Queue a request, which starts straight away if nothing's running. Returns why not, or null. */
  ask(request: AskRequest, once?: string): string | null {
    if (this.unavailable) return this.unavailable;
    if (once && this.queuedOnce.has(once)) return null;
    const id = `r${Date.now().toString(36)}${++this.seq}`;
    if (once) this.queuedOnce.set(once, id);
    const about = aboutTarget(request.target);
    const turn: Turn = {
      id,
      prompt: request.prompt,
      ...(about && { about }),
      ...(request.target && { page: request.target.page }),
      ...(request.target?.element && { selector: request.target.element.selector }),
      status: 'queued',
      parts: [],
    };
    this.turns = [...this.turns, turn].slice(-MAX_TURNS);
    this.prompts.set(id, buildPrompt(request));
    this.startNext();
    this.broadcast();
    return null;
  }

  private update(id: string, change: (t: Turn) => Turn) {
    this.turns = this.turns.map((t) => (t.id === id ? change(t) : t));
  }

  private isRunning(id: string) {
    return this.turns.some((t) => t.id === id && t.status === 'running');
  }

  private startNext() {
    if (this.current) return;
    const next = this.turns.find((t) => t.status === 'queued');
    if (next) this.run(next);
  }

  private run(turn: Turn, resume = this.sessionId) {
    for (const [key, id] of this.queuedOnce) if (id === turn.id) this.queuedOnce.delete(key);
    this.update(turn.id, (t) => ({ ...t, status: 'running' }));
    this.o.setStatus({ text: 'Working on it', ...(turn.page && { page: turn.page }) });
    let said = false;
    this.current = new ClaudeProcess(
      {
        bin: this.o.bin,
        args: claudeArgs({ root: this.o.root, mcpUrl: this.o.mcpUrl(), token: this.o.token, sessionId: resume }),
        cwd: this.o.root,
        env: claudeEnv(process.env),
        prompt: this.prompts.get(turn.id) ?? turn.prompt,
      },
      (event) => {
        said = this.take(turn, event) || said;
      },
      (end) => {
        if (resume && !said && !end.ok && this.conversationGone(turn.id, end)) this.startOver(turn);
        else this.finish(turn.id, end.ok ? 'done' : 'failed', end.detail);
      },
    );
  }

  /** The conversation it was asked to carry on no longer exists. */
  private conversationGone(id: string, { detail, stderr }: RunEnd) {
    return this.isRunning(id) && /no conversation found/i.test(`${stderr} ${detail}`);
  }

  /** Better a new conversation than failing every request from here on. */
  private startOver(turn: Turn) {
    this.sessionId = undefined;
    this.run(turn, undefined);
  }

  /** One event from a run. Returns whether it produced anything the person sees. */
  private take(turn: Turn, event: Exclude<StreamEvent, { type: 'result' }>): boolean {
    // A run on its way out after being stopped has nothing more to add, least of all to a new conversation.
    if (!this.isRunning(turn.id)) return false;
    if (event.type === 'session') {
      this.sessionId = event.id;
      this.save();
      return false;
    }
    if (event.type === 'text') {
      this.update(turn.id, (t) => ({ ...t, parts: withText(t.parts, event.text) }));
      this.broadcastSoon();
      return true;
    }
    const text = describeTool(event.name, event.input);
    if (text) {
      this.update(turn.id, (t) => ({ ...t, parts: [...t.parts, { kind: 'tool', text }] }));
      this.o.setStatus({ text, ...(turn.page && { page: turn.page }) });
      this.broadcastSoon();
    }
    return !!text;
  }

  private finish(id: string, status: TurnStatus, detail: string) {
    this.current = null;
    this.prompts.delete(id);
    this.approvals.denyAll('The run ended.');
    this.update(id, (t) => {
      if (t.status !== 'running') return t;
      return { ...t, status, ...(status === 'failed' && { error: detail.slice(0, 2000) || 'Claude stopped.' }) };
    });
    this.o.setStatus(null);
    this.save();
    this.startNext();
    this.broadcast();
  }

  /** Stop the run in progress, and whatever's waiting behind it. */
  stop(): void {
    this.turns = this.turns.map((t) => (isOpen(t) ? { ...t, status: 'stopped' } : t));
    this.queuedOnce.clear();
    this.prompts.clear();
    this.approvals.denyAll('The person stopped this run.');
    this.current?.stop();
    this.broadcast();
  }

  /** Start a new conversation. */
  clear(): void {
    this.stop();
    this.turns = [];
    this.sessionId = undefined;
    this.notice = null;
    this.save();
    this.broadcast();
  }

  /** The canvas is closing. */
  close(): void {
    clearTimeout(this.broadcastTimer);
    this.current?.kill();
  }
}
