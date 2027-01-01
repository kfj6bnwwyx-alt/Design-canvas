import { type ChildProcess, spawn } from 'node:child_process';
import path from 'node:path';
import type { AppStatus } from '../src/shared/appStatus.ts';
import { withoutAgentMarks } from './agentEnv.ts';
import { AlsoScripts } from './alsoScripts.ts';
import { AppAddress } from './appAddress.ts';
import { Follower } from './appFollower.ts';
import { withoutSecrets } from './claude/command.ts';
import { firstExisting } from './detect/files.ts';
import { type Announced, AnnouncementReader } from './devAddress.ts';
import { answers, servesPage } from './devFollow.ts';
import { isThisMachine } from './http.ts';
import { readProjectFile } from './ownFile.ts';
import { runnerOf, scriptText } from './scriptText.ts';

export const SCRIPTS = ['dev', 'start'];
// Terminal colours and cursor moves, which a dev server's output is full of.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

interface DevCommand {
  runner: string;
  script: string;
  /** What the script runs, as package.json has it. */
  text: string;
  /** A file here that can change what a package manager really runs, whatever the script says. */
  overriddenBy: string | null;
}

const RUNNER_CONFIGS = ['.npmrc', '.yarnrc', '.yarnrc.yml', '.pnpmfile.cjs', 'bunfig.toml'];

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
  return { runner: await runnerOf(root), script, text, overriddenBy };
}

/** How long the target's port may stay empty after the script first says where it is, before the canvas follows it. */
const FOLLOW_GRACE = 3000;

/** How long the app's start waits for the `--also` scripts to say where they are. */
const ALSO_WAIT = 15_000;

interface DevServerOptions {
  /** The canvas's own ports, which the app is never followed to. */
  ownPorts?: () => readonly number[];
  /** In place of `FOLLOW_GRACE`. */
  grace?: number;
  /** Scripts of the project's package.json to start before the app's, named by the person on the command line. */
  also?: string[];
  /** In place of `ALSO_WAIT`. */
  alsoWait?: number;
}

/** What the status says while there's no app at all. */
const NO_APP = {
  up: true,
  command: null,
  runs: null,
  overriddenBy: null,
  starting: false,
  output: '',
  failed: false,
  also: [],
};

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
  /** Where it says it is, read from its output and its errors, each as it comes. */
  private readers: AnnouncementReader[] = [];
  /** It ended well after saying where it is: the app was left running in the background, out of reach of `stop`. */
  private handedOff = false;
  private failed = false;
  private readonly address: AppAddress;
  /** Where the app is shown from when the script comes up elsewhere. */
  private readonly follower: Follower;
  /** Scripts started before the app's, which the person asked for by name. */
  private readonly also: AlsoScripts;
  private readonly alsoWait: number;
  /** The start under way while it waits for those scripts; cleared by `stop`, which calls it off. */
  private launching: object | null = null;
  /** The status check under way: several pages polling at once get the same answer, not a check each. */
  private reaching: Promise<boolean> | null = null;

  constructor(
    private readonly root: string,
    target: string | AppAddress,
    private readonly noApp = false,
    options: DevServerOptions = {},
  ) {
    this.address = typeof target === 'string' ? new AppAddress(target) : target;
    this.also = new AlsoScripts(root, options.also ?? []);
    this.alsoWait = options.alsoWait ?? ALSO_WAIT;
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
      starting: !!this.child || !!this.launching,
      output: this.output,
      failed: this.failed && !up,
      shownFrom: this.address.movedTo,
      moveId: this.address.moveId,
      notFollowed: up ? null : this.follower.notFollowed,
      also: command ? await this.also.describe() : [],
    };
  }

  /** Whether the app answers, where it's shown from: see `Follower`. */
  private reach(): Promise<boolean> {
    this.reaching ??= this.check().finally(() => {
      this.reaching = null;
    });
    return this.reaching;
  }

  private async check(): Promise<boolean> {
    // What it left running has gone too: it stopped, as far as anyone can tell.
    if (this.handedOff && !(await this.stillServing())) {
      this.handedOff = false;
      this.failed = true;
      this.follower.reset();
    }
    return this.follower.reach(this.child || this.handedOff ? this.announced() : null);
  }

  /** Whether anything still answers where it said it is. */
  private async stillServing(): Promise<boolean> {
    const named = this.address.named;
    const urls = this.announced().map((a) => new URL(`${a.protocol}//${a.hostname ?? named.hostname}:${a.port}/`));
    return (await Promise.all(urls.map((url) => answers(url)))).some(Boolean);
  }

  /** Every address it has said it's at, in its output and its errors. */
  private announced(): Announced[] {
    const all = new Map(this.readers.flatMap((r) => r.found).map((a) => [`${a.protocol}${a.hostname}:${a.port}`, a]));
    return [...all.values()];
  }

  /** Keep what it printed: the last line, to explain a wait, and where it says it is. */
  private note(reader: AnnouncementReader, text: string): void {
    reader.push(text);
    if (reader.found.length) this.follower.heard();
    const lines = text.replace(ANSI, '').split(/\r?\n/);
    const last = lines.map((l) => l.trim()).findLast(Boolean);
    if (last) this.output = last.slice(0, 200);
  }

  /** Start it, unless it's already going. Returns false when this project has nothing to run. */
  async start(): Promise<boolean> {
    if (this.child || this.launching) return true;
    const command = this.noApp ? null : await this.command();
    if (!command) return false;
    if (this.launching) return true;
    this.output = '';
    this.handedOff = false;
    this.failed = false;
    // A new run says afresh where it is.
    this.follower.reset();
    // What the app needs goes first, the same way. Nothing it prints says where the app is.
    const launch = {};
    this.launching = launch;
    await this.also.start(process.env);
    if (this.launching !== launch) return true;
    if (!this.also.any) this.launch(command);
    // Not waited for here: the page asks how it's going, and is told it's starting.
    else
      void this.also.ready(this.alsoWait).then(() => {
        if (this.launching === launch) this.launch(command);
      });
    return true;
  }

  private launch(command: DevCommand): void {
    this.launching = null;
    // Its own process group, so stopping it takes the server the runner started, too.
    const child = spawn(command.runner, ['run', command.script], {
      cwd: this.root,
      // It's the project's code, and not in a sandbox: the person sees what it runs, and it doesn't get their tokens.
      // Nor is it told an AI agent started it, though the canvas may run in one: some dev servers then run otherwise.
      env: withoutAgentMarks(withoutSecrets(process.env)),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    this.readers = [child.stdout, child.stderr].map((stream) => {
      const reader = new AnnouncementReader();
      stream?.setEncoding('utf8');
      stream?.on('data', (text: string) => this.note(reader, text));
      stream?.on('end', () => reader.end());
      return reader;
    });
    const ended = (code?: number | null) => {
      if (this.child !== child) return;
      this.child = null;
      // Ending well once it has said where it is, it left the app running on its own (Astro does, under an agent).
      this.handedOff = code === 0 && this.announced().length > 0;
      if (this.handedOff) return;
      this.failed = true;
      // Where it came up has gone with it: look where the target says again.
      this.follower.reset();
    };
    child.once('error', (err) => {
      this.output = err.message;
      ended();
    });
    // Once its output is all read, so what it said last counts.
    child.once('close', ended);
  }

  stop(): void {
    this.launching = null;
    this.also.stop();
    const pid = this.child?.pid;
    this.child = null;
    this.handedOff = false;
    this.follower.reset();
    if (!pid) return;
    try {
      process.kill(-pid);
    } catch {
      // Already gone.
    }
  }
}
