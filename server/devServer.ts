import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AppStatus } from '../src/shared/appStatus.ts';
import { AppAddress } from './appAddress.ts';
import { Follower } from './appFollower.ts';
import { withoutSecrets } from './claude/command.ts';
import { firstExisting } from './detect/files.ts';
import { ANNOUNCEMENT_SPAN, announcedAddresses } from './devAddress.ts';
import { answers, servesPage } from './devFollow.ts';
import { isThisMachine } from './http.ts';
import { readProjectFile } from './ownFile.ts';

const SCRIPTS = ['dev', 'start'];
const RUNNERS: [lockfile: string, runner: string][] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
];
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

/** How long the target's port may stay empty after the script first says where it is, before the canvas follows it. */
export const FOLLOW_GRACE = 3000;

export interface DevServerOptions {
  /** The canvas's own ports, which the app is never followed to. */
  ownPorts?: () => number[];
  /** In place of `FOLLOW_GRACE`. */
  grace?: number;
}

/** What the status says while there's no app at all. */
const NO_APP = { up: true, command: null, runs: null, overriddenBy: null, starting: false, output: '', failed: false };

/**
 * The project's dev server, when someone asks the canvas to start it. It only ever runs the project's own script,
 * named in its package.json, never a command from a request; and only for a target on this machine, since starting
 * it here couldn't bring up anything else. When the script says it came up on another port of this machine and the
 * target's port stays empty, the app is shown from there (see `Follower`), until the target's port serves the page
 * again or the script ends.
 */
export class DevServer {
  private child: ChildProcess | null = null;
  private output = '';
  /** The start of what it printed, where a dev server says where it is. */
  private head = '';
  private failed = false;
  private readonly address: AppAddress;
  /** Where the app is shown from when the script comes up elsewhere. */
  private readonly follower: Follower;
  /** The status check under way: several pages polling at once get the same answer, not a check each. */
  private reaching: Promise<boolean> | null = null;

  constructor(
    private readonly root: string,
    target: string | AppAddress,
    private readonly noApp = false,
    options: DevServerOptions = {},
  ) {
    this.address = typeof target === 'string' ? new AppAddress(target) : target;
    this.follower = new Follower(
      this.address,
      { answers, servesPage },
      { grace: options.grace ?? FOLLOW_GRACE, ownPorts: options.ownPorts },
    );
  }

  private get target(): URL {
    return this.address.named;
  }

  private async command() {
    return isThisMachine(this.target.hostname) ? findDevCommand(this.root) : null;
  }

  async status(): Promise<AppStatus> {
    if (this.noApp) return { ...NO_APP, folder: this.root, shownFrom: null, moveId: null, notFollowed: null };
    const [up, command] = await Promise.all([this.reach(), this.command()]);
    return {
      up,
      command: command && `${command.runner} run ${command.script}`,
      runs: command?.text ?? null,
      overriddenBy: command?.overriddenBy ?? null,
      folder: this.root,
      starting: !!this.child,
      output: this.output,
      failed: this.failed && !up,
      shownFrom: this.address.movedTo,
      moveId: this.address.moveId,
      notFollowed: up ? null : this.follower.notFollowed,
    };
  }

  /** Whether the app answers, where it's shown from: see `Follower`. */
  private reach(): Promise<boolean> {
    this.reaching ??= this.follower.reach(this.child ? announcedAddresses(this.head) : null).finally(() => {
      this.reaching = null;
    });
    return this.reaching;
  }

  /** Keep what it printed: the last line, to explain a wait, and the start, where it says where it is. */
  private note(chunk: Buffer): void {
    const text = chunk.toString();
    if (this.head.length < ANNOUNCEMENT_SPAN) this.head += text.slice(0, ANNOUNCEMENT_SPAN - this.head.length);
    if (announcedAddresses(this.head).length) this.follower.heard();
    const lines = text.replace(ANSI, '').split(/\r?\n/);
    const last = lines.map((l) => l.trim()).findLast(Boolean);
    if (last) this.output = last.slice(0, 200);
  }

  /** Start it, unless it's already going. Returns false when this project has nothing to run. */
  async start(): Promise<boolean> {
    if (this.child) return true;
    const command = this.noApp ? null : await this.command();
    if (!command) return false;
    this.output = '';
    this.head = '';
    this.failed = false;
    // A new run says afresh where it is.
    this.follower.reset();
    // Its own process group, so stopping it takes the server the runner started, too.
    const child = spawn(command.runner, ['run', command.script], {
      cwd: this.root,
      // It's the project's code, and not in a sandbox: the person sees what it runs, and it doesn't get their tokens.
      env: withoutSecrets(process.env),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    const note = (chunk: Buffer) => this.note(chunk);
    child.stdout?.on('data', note);
    child.stderr?.on('data', note);
    const ended = () => {
      if (this.child !== child) return;
      this.child = null;
      this.failed = true;
      // Where it came up has gone with it: look where the target says again.
      this.follower.reset();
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
    this.follower.reset();
    if (!pid) return;
    try {
      process.kill(-pid);
    } catch {
      // Already gone.
    }
  }
}
