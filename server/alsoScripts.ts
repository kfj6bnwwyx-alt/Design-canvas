import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import type { AlsoStatus } from '../src/shared/appStatus.ts';
import { withoutAgentMarks } from './agentEnv.ts';
import { type AlsoValue, alsoValues, parseAlso } from './alsoValue.ts';
import { withoutSecrets } from './claude/command.ts';
import { firstExisting } from './detect/files.ts';
import { AnnouncementReader } from './devAddress.ts';
import { readProjectFile } from './ownFile.ts';
import { pathOk } from './pathWait.ts';
import { portAnswers } from './portWait.ts';
import { runnerOf, scriptText } from './scriptText.ts';

// Terminal colours and cursor moves, which a script's output is full of.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

/** A script name is a name in the project's package.json and never an option or a command line. */
const NAME = /^[A-Za-z0-9_][\w:.@/-]{0,99}$/;

/**
 * What a script that only rebuilds files prints: it never says an address, so there is nothing to wait for. Narrow on
 * purpose, since servers that restart (nodemon) say they are watching too.
 */
const ONLY_WATCHES = /watching for file changes|\[watch\] build/i;

/** The package manager's echo of the script before it runs (`> node api.js`), which is not the script speaking. */
const ECHOED = /^>.*$/gm;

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
export async function alsoProblem(root: string, values: string[]): Promise<string | null> {
  const scripts = await scriptsOf(root);
  for (const value of values) {
    const parsed = parseAlso(value);
    if ('problem' in parsed) return parsed.problem;
    const name = parsed.script;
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
  /** Resolves once there's nothing more to wait for: it said where it is, it only watches files, or it's gone. */
  private spoken: Promise<void> = Promise.resolve();
  private speak: () => void = () => {};
  private heard = true;
  private unheard = false;
  /** Calls off the asking of its port. */
  private asking: AbortController | null = null;
  readonly script: string;
  /** The port the person said to wait for, or null: then what it prints says when it's ready. */
  private readonly port: number | null;
  /** A path on that port that must answer, or null: then a connection is enough. */
  private readonly path: string | null;

  constructor(
    private readonly root: string,
    { script, port, path }: AlsoValue,
  ) {
    this.script = script;
    this.port = port;
    this.path = path;
  }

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
      ...(this.port !== null && { port: this.port }),
      ...(this.path !== null && { path: this.path }),
      ...(this.unheard && { unheard: true }),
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

  private settled(): void {
    this.heard = true;
    this.unheard = false;
    this.asking?.abort();
    this.speak();
  }

  /** When it has said where it is, or there's no point waiting. */
  whenSpoken(): Promise<void> {
    return this.spoken;
  }

  /** The app is starting without having heard from it, after `waited` ms. */
  givenUpOn(waited: number): void {
    if (this.heard) return;
    this.unheard = true;
    this.asking?.abort();
    if (this.port === null) return;
    const after = `${Math.round(waited / 1000)} s`;
    process.stderr.write(`--also ${this.script}: ${this.silence()} in ${after}; starting the app anyway.\n`);
  }

  private silence(): string {
    if (this.path === null) return `nothing answered on port ${this.port}`;
    return `${this.path} on port ${this.port} did not answer with a status under 500`;
  }

  private listen(child: ChildProcess): void {
    for (const stream of [child.stdout, child.stderr]) {
      // What it says is only for knowing it's ready: it is never taken for where the app is.
      const reader = new AnnouncementReader();
      stream?.setEncoding('utf8');
      stream?.on('data', (text: string) => {
        const said = text.replace(ECHOED, '');
        this.note(text);
        // With a port named, only that port says it's ready.
        if (this.port !== null) return;
        if (ONLY_WATCHES.test(said.replace(ANSI, ''))) this.settled();
        reader.push(said);
        if (reader.found.length) this.settled();
      });
    }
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
    this.heard = false;
    this.unheard = false;
    this.spoken = new Promise((resolve) => {
      this.speak = resolve;
    });
    const runner = await runnerOf(this.root);
    const child = spawn(runner, ['run', this.script], {
      cwd: this.root,
      env: withoutAgentMarks(withoutSecrets(env)),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    this.listen(child);
    const ended = (code?: number | null) => {
      if (this.child !== child) return;
      this.child = null;
      this.state = code === 0 ? 'ended' : 'failed';
      // Ending well with a port still to answer, it has put the server in the background: the wait goes on.
      if (this.port === null || code !== 0) this.settled();
    };
    child.once('error', (err) => {
      this.output = err.message;
      ended(1);
    });
    child.once('close', ended);
    if (this.port !== null) void this.ask(this.port);
  }

  private async ask(port: number): Promise<void> {
    const asking = new AbortController();
    this.asking = asking;
    const { path } = this;
    const probe = path === null ? undefined : () => pathOk(port, path, asking.signal);
    if (await portAnswers(port, asking.signal, probe)) this.settled();
  }

  stop(): void {
    const pid = this.child?.pid;
    this.child = null;
    if (this.state === 'running') this.state = 'idle';
    this.settled();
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

  /** `values` as typed after `--also`, already found to have no problem (`alsoProblem`). */
  constructor(root: string, values: string[]) {
    this.scripts = alsoValues(values).map((value) => new Also(root, value));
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

  /**
   * Wait until each has said where it is (or the port or path named for it answers), or there is nothing to wait for, and no
   * longer than `limit` ms: what's still silent then is marked, and the app starts anyway.
   */
  async ready(limit: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        for (const script of this.scripts) script.givenUpOn(limit);
        resolve();
      }, limit);
    });
    await Promise.race([Promise.all(this.scripts.map((s) => s.whenSpoken())), late]);
    clearTimeout(timer);
  }

  stop(): void {
    for (const script of this.scripts) script.stop();
  }
}
