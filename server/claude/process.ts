import type { ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { RunTokens } from '../../src/shared/runCost.ts';
import { startTool } from '../tools.ts';
import { addTokens } from './runCost.ts';
import { readLine, type StreamEvent } from './stream.ts';

/** A run asked to stop gets this long before it's made to. */
const KILL_AFTER = 5000;
/** Something a run left going (a dev server it started) can hold its output open after it's gone. */
const CLOSE_AFTER_EXIT = 2000;

export interface RunEnd {
  ok: boolean;
  /** What it said went wrong: its result's error, or else what it wrote to stderr. */
  detail: string;
  /** The end of what it wrote to stderr. */
  stderr: string;
  /** What its model calls took, where it says. */
  tokens?: RunTokens;
}

interface Launch {
  bin: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  prompt: string;
}

/** One run of `claude -p`, in a process group of its own, so that stopping it takes what it started with it. */
export class ClaudeProcess {
  private readonly child: ChildProcess;
  private killTimer: NodeJS.Timeout | undefined;

  constructor(
    launch: Launch,
    onEvent: (event: Exclude<StreamEvent, { type: 'result' }>) => void,
    onEnd: (end: RunEnd) => void,
  ) {
    const child = startTool(launch.bin, launch.args, {
      cwd: launch.cwd,
      env: launch.env,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    // A command that's already gone can't take its prompt; that shows up as its exit.
    child.stdin?.on('error', () => {});
    child.stdin?.end(launch.prompt);

    let error: string | null = null;
    let tokens: RunTokens | undefined;
    let stderr = '';
    let exitCode: number | null = null;
    let closeTimer: NodeJS.Timeout | undefined;
    child.stderr?.on('data', (c: Buffer) => {
      stderr = (stderr + c.toString()).slice(-2000);
    });
    createInterface({ input: child.stdout as NodeJS.ReadableStream }).on('line', (line) => {
      for (const event of readLine(line)) {
        if (event.type === 'result') {
          error = event.error;
          tokens = addTokens(tokens, event.tokens);
        } else onEvent(event);
      }
    });
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      // killTimer keeps running: the leader going says nothing about what it started, which may be ignoring SIGTERM.
      clearTimeout(closeTimer);
      onEnd({ ok: exitCode === 0 && !error, detail: error ?? stderr.trim(), stderr, ...(tokens && { tokens }) });
    };
    child.on('error', (err) => {
      error = err.message;
    });
    child.on('exit', (code) => {
      exitCode = code;
      closeTimer = setTimeout(end, CLOSE_AFTER_EXIT);
    });
    child.on('close', (code) => {
      exitCode = code;
      end();
    });
  }

  private signal(signal: NodeJS.Signals) {
    const { pid } = this.child;
    if (!pid) return;
    try {
      process.kill(-pid, signal);
    } catch {
      // Already gone.
    }
  }

  /** Ask it to stop, and make it if it doesn't. */
  stop(): void {
    this.signal('SIGTERM');
    clearTimeout(this.killTimer);
    this.killTimer = setTimeout(() => this.signal('SIGKILL'), KILL_AFTER);
    this.killTimer.unref();
  }

  /** The canvas is going, with no time to wait. */
  kill(): void {
    this.signal('SIGTERM');
  }
}
