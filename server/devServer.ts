import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import type { AppStatus } from '../src/shared/appStatus.ts';
import { withoutSecrets } from './claude/command.ts';
import { firstExisting } from './detect/files.ts';
import { isThisMachine } from './http.ts';
import { readProjectFile } from './ownFile.ts';

const SCRIPTS = ['dev', 'start'];
const RUNNERS: [lockfile: string, runner: string][] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
];
const PROBE_TIMEOUT = 500;
// Terminal colours and cursor moves, which a dev server's output is full of.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

export interface DevCommand {
  runner: string;
  script: string;
  /** What the script runs, as package.json has it. */
  text: string;
  /** A file here that can change what a package manager really runs, whatever the script says. */
  overriddenBy: string | null;
}

const RUNNER_CONFIGS = ['.npmrc', '.yarnrc', '.yarnrc.yml', '.pnpmfile.cjs', 'bunfig.toml'];

/** Past this, nobody reads what they're about to run, so it isn't offered. */
const MAX_SCRIPT = 2000;

/**
 * What the script and its `pre` and `post` steps run, for the person to read before saying go. Spaces, line breaks and
 * characters that don't show could otherwise hide the end of it.
 */
function scriptText(scripts: Record<string, unknown>, script: string): string | null {
  const steps = [`pre${script}`, script, `post${script}`].map((name) => scripts[name]);
  const text = steps
    .filter((step) => typeof step === 'string')
    .join(' && ')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim();
  return text.length > MAX_SCRIPT ? null : text;
}

/** The runner and script that start this project's dev server, read from its package.json and lockfile. */
export async function findDevCommand(root: string): Promise<DevCommand | null> {
  const pkg = await readProjectFile(path.join(root, 'package.json')).catch(() => '');
  let scripts: Record<string, unknown> = {};
  try {
    scripts = JSON.parse(pkg).scripts ?? {};
  } catch {
    return null;
  }
  const script = SCRIPTS.find((s) => typeof scripts[s] === 'string');
  if (!script) return null;
  const text = scriptText(scripts, script);
  if (text === null) return null;
  const overriddenBy = await firstExisting(root, RUNNER_CONFIGS);
  for (const [lockfile, runner] of RUNNERS) {
    const found = await fs.access(path.join(root, lockfile)).then(
      () => true,
      () => false,
    );
    if (found) return { runner, script, text, overriddenBy };
  }
  return { runner: 'npm', script, text, overriddenBy };
}

/** Whether anything answers on the target's port. */
function reachable(target: URL): Promise<boolean> {
  const port = Number(target.port) || (target.protocol === 'https:' ? 443 : 80);
  return new Promise((resolve) => {
    const socket = net.connect({ host: target.hostname.replace(/^\[|\]$/g, ''), port, timeout: PROBE_TIMEOUT });
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/**
 * The project's dev server, when someone asks the canvas to start it. It only ever runs the project's own script,
 * named in its package.json, never a command from a request; and only for a target on this machine, since starting
 * it here couldn't bring up anything else.
 */
export class DevServer {
  private child: ChildProcess | null = null;
  private output = '';
  private failed = false;
  private readonly target: URL;

  constructor(
    private readonly root: string,
    target: string,
    private readonly noApp = false,
  ) {
    this.target = new URL(target);
  }

  private async command() {
    return isThisMachine(this.target.hostname) ? findDevCommand(this.root) : null;
  }

  async status(): Promise<AppStatus> {
    if (this.noApp)
      return {
        up: true,
        command: null,
        runs: null,
        overriddenBy: null,
        folder: this.root,
        starting: false,
        output: '',
        failed: false,
      };
    const [up, command] = await Promise.all([reachable(this.target), this.command()]);
    return {
      up,
      command: command && `${command.runner} run ${command.script}`,
      runs: command?.text ?? null,
      overriddenBy: command?.overriddenBy ?? null,
      folder: this.root,
      starting: !!this.child,
      output: this.output,
      failed: this.failed && !up,
    };
  }

  /** Start it, unless it's already going. Returns false when this project has nothing to run. */
  async start(): Promise<boolean> {
    if (this.child) return true;
    const command = this.noApp ? null : await this.command();
    if (!command) return false;
    this.output = '';
    this.failed = false;
    // Its own process group, so stopping it takes the server the runner started, too.
    const child = spawn(command.runner, ['run', command.script], {
      cwd: this.root,
      // It's the project's code, and not in a sandbox: the person sees what it runs, and it doesn't get their tokens.
      env: withoutSecrets(process.env),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    const note = (chunk: Buffer) => {
      const lines = chunk.toString().replace(ANSI, '').split(/\r?\n/);
      const last = lines.map((l) => l.trim()).findLast(Boolean);
      if (last) this.output = last.slice(0, 200);
    };
    child.stdout?.on('data', note);
    child.stderr?.on('data', note);
    const ended = () => {
      if (this.child !== child) return;
      this.child = null;
      this.failed = true;
    };
    child.once('error', (err) => {
      this.output = err.message;
      ended();
    });
    child.once('exit', ended);
    return true;
  }

  stop(): void {
    const pid = this.child?.pid;
    this.child = null;
    if (!pid) return;
    try {
      process.kill(-pid);
    } catch {
      // Already gone.
    }
  }
}
