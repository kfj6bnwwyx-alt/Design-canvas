import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import type { AlsoStatus } from '../src/shared/appStatus.ts';
import { withoutAgentMarks } from './agentEnv.ts';
import { withoutSecrets } from './claude/command.ts';
import { firstExisting } from './detect/files.ts';
import { readProjectFile } from './ownFile.ts';
import { runnerOf, scriptText } from './scriptText.ts';

// Terminal colours and cursor moves, which a script's output is full of.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

/** A script name is a name in the project's package.json and never an option or a command line. */
const NAME = /^[A-Za-z0-9_][\w:.@/-]{0,99}$/;

const RUNNER_CONFIGS = ['.npmrc', '.yarnrc', '.yarnrc.yml', '.pnpmfile.cjs', 'bunfig.toml'];

async function scriptsOf(root: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readProjectFile(path.join(root, 'package.json'))).scripts ?? {};
  } catch {
    return null;
  }
}

/**
 * Why these scripts, named with `--also`, can't be started, or null when each is one the project's package.json has.
 * Only a name from there is ever run: the option takes no command line.
 */
export async function alsoProblem(root: string, names: string[]): Promise<string | null> {
  const scripts = await scriptsOf(root);
  for (const name of names) {
    if (!NAME.test(name)) return `--also takes the name of a script in package.json, not ${JSON.stringify(name)}`;
    if (!scripts) return `--also ${name}: there is no readable package.json in ${root}`;
    if (typeof scripts[name] !== 'string') return `--also ${name}: package.json has no script named ${name}`;
    if (scriptText(scripts, name) === null) return `--also ${name}: that script is too long to show before it runs`;
  }
  return null;
}

/** One script started beside the app's: what it runs, whether it's going, and the last line it printed. */
class Also {
  private child: ChildProcess | null = null;
  private state: AlsoStatus['state'] = 'idle';
  private output = '';

  constructor(
    private readonly root: string,
    readonly script: string,
  ) {}

  /** Its runner and script, as the project has them, for the person to read. */
  async describe(): Promise<AlsoStatus> {
    const scripts = await scriptsOf(this.root);
    const runner = await runnerOf(this.root);
    return {
      script: this.script,
      command: `${runner} run ${this.script}`,
      runs: scripts && typeof scripts[this.script] === 'string' ? scriptText(scripts, this.script) : null,
      overriddenBy: await firstExisting(this.root, RUNNER_CONFIGS),
      state: this.state,
      output: this.output,
    };
  }

  private note(text: string): void {
    const last = text
      .replace(ANSI, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .findLast(Boolean);
    if (last) this.output = last.slice(0, 200);
  }

  /** Start it, in its own process group and with the app's own environment, unless it's already going. */
  async start(env: NodeJS.ProcessEnv): Promise<void> {
    if (this.child) return;
    this.output = '';
    // Only a script the project has: a name it doesn't have is never handed to the package manager.
    if (typeof (await scriptsOf(this.root))?.[this.script] !== 'string') {
      this.state = 'failed';
      this.output = `package.json has no script named ${this.script}`;
      return;
    }
    this.state = 'running';
    const runner = await runnerOf(this.root);
    const child = spawn(runner, ['run', this.script], {
      cwd: this.root,
      env: withoutAgentMarks(withoutSecrets(env)),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding('utf8');
      stream?.on('data', (text: string) => this.note(text));
    }
    const ended = (code?: number | null) => {
      if (this.child !== child) return;
      this.child = null;
      this.state = code === 0 ? 'ended' : 'failed';
    };
    child.once('error', (err) => {
      this.output = err.message;
      ended(1);
    });
    child.once('close', ended);
  }

  stop(): void {
    const pid = this.child?.pid;
    this.child = null;
    if (this.state === 'running') this.state = 'idle';
    if (!pid) return;
    try {
      process.kill(-pid);
    } catch {
      // Already gone.
    }
  }
}

/**
 * The scripts the person asked to start beside the app (`--also`), each from the project's package.json by name. They
 * start before the app's, the same way and with the same environment, stop when it stops, and what they print is
 * never read for where the app is.
 */
export class AlsoScripts {
  private readonly scripts: Also[];

  constructor(root: string, names: string[]) {
    this.scripts = [...new Set(names)].map((name) => new Also(root, name));
  }

  get any(): boolean {
    return this.scripts.length > 0;
  }

  describe(): Promise<AlsoStatus[]> {
    return Promise.all(this.scripts.map((s) => s.describe()));
  }

  async start(env: NodeJS.ProcessEnv): Promise<void> {
    for (const script of this.scripts) await script.start(env);
  }

  stop(): void {
    for (const script of this.scripts) script.stop();
  }
}
