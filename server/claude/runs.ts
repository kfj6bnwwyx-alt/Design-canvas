import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import type { AskRequest, ClaudeState, Turn, TurnStatus } from '../../src/shared/claude.ts';
import { Approvals } from './approvals.ts';
import { claudeArgs, claudeEnv } from './command.ts';
import { aboutTarget, buildPrompt } from './prompt.ts';
import { describeTool, readLine, type StreamEvent } from './stream.ts';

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

/**
 * Claude working for the person at the board: one conversation, one request at a time, each a run of `claude -p`
 * carrying on the last. The conversation is kept in `.canvas/claude.json`, so it's still there after a restart.
 */
export class ClaudeRuns {
  readonly approvals: Approvals;
  private turns: Turn[] = [];
  private sessionId: string | undefined;
  private unavailable: string | null;
  private child: ChildProcess | null = null;
  private seq = 0;
  private broadcastTimer: NodeJS.Timeout | undefined;
  /** Requests that shouldn't be queued twice, by key, while they wait. */
  private readonly queuedOnce = new Map<string, string>();
  /** What each waiting request tells Claude, which is more than the panel shows. */
  private readonly prompts = new Map<string, string>();

  constructor(private readonly o: RunsOptions) {
    this.unavailable = o.disabled ?? null;
    this.approvals = new Approvals(o.root, () => this.broadcast());
  }

  private get file() {
    return path.join(this.o.root, '.canvas', 'claude.json');
  }

  async load(): Promise<void> {
    try {
      const saved = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (typeof saved.sessionId === 'string') this.sessionId = saved.sessionId;
      // A run can't outlive the canvas: anything unfinished stopped with it.
      if (Array.isArray(saved.turns)) {
        this.turns = (saved.turns as Turn[]).map((t) =>
          t.status === 'running' || t.status === 'queued' ? { ...t, status: 'stopped' as const } : t,
        );
      }
    } catch {
      // nothing saved yet
    }
    if (!this.unavailable && !(await commandWorks(this.o.bin))) this.unavailable = NOT_INSTALLED;
  }

  state(): ClaudeState {
    return { unavailable: this.unavailable, turns: this.turns, approvals: this.approvals.list() };
  }

  private broadcast() {
    clearTimeout(this.broadcastTimer);
    this.broadcastTimer = undefined;
    this.o.onState(this.state());
  }

  private broadcastSoon() {
    this.broadcastTimer ??= setTimeout(() => this.broadcast(), BROADCAST_EVERY).unref();
  }

  private async save() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, `${JSON.stringify({ sessionId: this.sessionId, turns: this.turns }, null, 2)}\n`);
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

  private startNext() {
    if (this.child) return;
    const next = this.turns.find((t) => t.status === 'queued');
    if (next) this.run(next);
  }

  private run(turn: Turn, resume = this.sessionId) {
    for (const [key, id] of this.queuedOnce) if (id === turn.id) this.queuedOnce.delete(key);
    this.update(turn.id, (t) => ({ ...t, status: 'running' }));
    this.o.setStatus({ text: 'Working on it', ...(turn.page && { page: turn.page }) });
    const args = claudeArgs({ mcpUrl: this.o.mcpUrl(), token: this.o.token, sessionId: resume });
    const child = spawn(this.o.bin, args, {
      cwd: this.o.root,
      env: claudeEnv(process.env),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdin?.end(this.prompts.get(turn.id) ?? turn.prompt);

    let error: string | null = null;
    let said = false;
    let stderr = '';
    child.stderr?.on('data', (c: Buffer) => {
      stderr = (stderr + c.toString()).slice(-2000);
    });
    createInterface({ input: child.stdout as NodeJS.ReadableStream }).on('line', (line) => {
      for (const event of readLine(line)) {
        if (event.type === 'result') error = event.error;
        else said = this.take(turn, event) || said;
      }
    });
    child.on('error', (err) => {
      error = err.message;
    });
    child.on('close', (code) => {
      // The conversation it was asked to carry on is gone: start a new one rather than failing every request.
      if (resume && !said && code !== 0 && /no conversation found/i.test(`${stderr} ${error ?? ''}`)) {
        this.sessionId = undefined;
        this.run(turn, undefined);
        return;
      }
      this.finish(turn.id, code === 0 && !error ? 'done' : 'failed', error ?? stderr.trim());
    });
  }

  /** One event from a run. Returns whether it produced anything the person sees. */
  private take(turn: Turn, event: Exclude<StreamEvent, { type: 'result' }>): boolean {
    if (event.type === 'session') {
      this.sessionId = event.id;
      return false;
    }
    if (event.type === 'text') {
      this.update(turn.id, (t) => {
        const last = t.parts.at(-1);
        return last?.kind === 'text'
          ? { ...t, parts: [...t.parts.slice(0, -1), { kind: 'text', text: last.text + event.text }] }
          : { ...t, parts: [...t.parts, { kind: 'text', text: event.text }] };
      });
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
    this.child = null;
    this.prompts.delete(id);
    this.approvals.denyAll('The run ended.');
    this.update(id, (t) => {
      if (t.status !== 'running') return t;
      return { ...t, status, ...(status === 'failed' && { error: detail.slice(0, 2000) || 'Claude stopped.' }) };
    });
    this.o.setStatus(null);
    this.save().catch(() => {});
    this.startNext();
    this.broadcast();
  }

  /** Stop the run in progress, and whatever's waiting behind it. */
  stop(): void {
    this.turns = this.turns.map((t) => (t.status === 'queued' || t.status === 'running' ? stopped(t) : t));
    this.queuedOnce.clear();
    this.approvals.denyAll('The person stopped this run.');
    this.child?.kill('SIGTERM');
    this.broadcast();
  }

  /** Start a new conversation. */
  clear(): void {
    this.stop();
    this.turns = [];
    this.sessionId = undefined;
    this.save().catch(() => {});
    this.broadcast();
  }

  /** The canvas is closing. */
  close(): void {
    clearTimeout(this.broadcastTimer);
    this.child?.kill('SIGTERM');
  }
}

const stopped = (t: Turn): Turn => ({ ...t, status: 'stopped' });
