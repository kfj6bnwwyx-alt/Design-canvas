import { MCP_PATH } from '../mcp.ts';
import type { ToolName } from '../tools.ts';

/** One thing a machine needs. An optional one only costs a feature. */
export interface Check {
  name: string;
  ok: boolean;
  /** What's wrong, or what's there. */
  detail?: string;
  /** What to do about it. */
  fix?: string;
  optional?: boolean;
  /** Its name in the one line that says what works. */
  short?: string;
  /** Told only with `--all`: nothing the person has is wrong. */
  extra?: boolean;
  /** Said in place of the name and detail. */
  told?: string;
}

export interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type ScreenshotState = 'works' | 'no-package' | 'no-chrome';

/** How setup finds things out, so that it can be tested without this machine. */
export interface Probes {
  nodeVersion: string;
  claudeBin: string;
  ghBin: string;
  run: (bin: string, args: string[]) => Promise<CommandResult>;
  /** Whether a real Chrome starts for screenshots, or which piece is missing: the `playwright-core` package or Chrome. */
  screenshots: () => Promise<ScreenshotState>;
  /** Whether the canvas runs from a clone, not an installed package (install.ts). */
  fromClone: boolean;
  /** Why commands in a run wouldn't be sandboxed here, or null. */
  whyNoSandbox: () => Promise<string | null>;
  /** The ports among these that something's already listening on. */
  portsInUse: (ports: number[]) => Promise<number[]>;
  otherAgents: () => Promise<string[]>;
  /** Why a tool that only the project has isn't used, or null. */
  whyPassedOver: (tool: ToolName) => string | null;
  /** The text of this folder's `.mcp.json`, or nothing. */
  folderServers: () => Promise<string>;
}

const MIN_NODE = 22;
const INSTALL_CLAUDE = 'Install Claude Code from https://claude.com/claude-code';
const WITHOUT_CLAUDE = "Claude can't write changes to your code";
/** What having no Claude Code loses, which is less where another agent can write the changes. */
const noClaude = (others: string[]) =>
  `Claude Code isn't installed. ${
    others.length
      ? `${others.join(' and ')} can still write your changes, from the board.`
      : "You can look and change things, but Claude can't write them to your code."
  }`;

type Base = Pick<Check, 'name' | 'optional'>;

const mcpUrl = (port: number) => `http://localhost:${port}${MCP_PATH}`;

/** The command that connects Claude in every folder. Without a scope it would only work in the folder it was run in. */
export const connectArgs = (port: number) => [
  'mcp',
  'add',
  '--scope',
  'user',
  '--transport',
  'http',
  'canvas',
  mcpUrl(port),
];

export function checkNode(version: string): Check {
  const major = Number(/^v?(\d+)/.exec(version)?.[1] ?? 0);
  return major >= MIN_NODE
    ? { name: 'Node', ok: true, short: 'Node', detail: version }
    : { name: 'Node', ok: false, detail: version, fix: `Install Node ${MIN_NODE} or newer from https://nodejs.org` };
}

/** Whether the JSON from `claude auth status` says so. Only that: the rest of it is the person's account. */
export function isSignedIn(stdout: string): boolean {
  try {
    return (JSON.parse(stdout) as { loggedIn?: unknown }).loggedIn === true;
  } catch {
    return false;
  }
}

async function checkClaude({ run, claudeBin, whyPassedOver }: Probes, others: string[]): Promise<Check[]> {
  const installed = await run(claudeBin, ['--version']);
  if (installed.code !== 0) {
    const only = whyPassedOver('claude');
    const said = only ? { told: only } : { told: noClaude(others), fix: INSTALL_CLAUDE };
    return [{ name: 'Claude Code', ok: false, optional: true, detail: 'not found', ...said }];
  }
  const status = await run(claudeBin, ['auth', 'status', '--json']);
  const signedIn = isSignedIn(status.stdout);
  return [
    // Not said to work while it can't be used: its sign-in says why.
    { name: 'Claude Code', ok: true, detail: installed.stdout.trim(), ...(signedIn && { short: 'Claude Code' }) },
    signedIn
      ? { name: 'Claude Code sign-in', ok: true }
      : {
          name: 'Claude Code sign-in',
          ok: false,
          optional: true,
          detail: `not signed in. ${WITHOUT_CLAUDE}`,
          fix: 'Run: claude auth login',
        },
  ];
}

/** `claude mcp list` names any server with this address, however it was added: by this command or by the plugin. */
const listsCanvas = (listed: string, port: number) => listed.includes(mcpUrl(port));

/** Whether a folder's `.mcp.json` has it. Anyone may have written that, so it's only looked at for this one address. */
function namesCanvas(text: string, port: number): boolean {
  try {
    const { mcpServers } = JSON.parse(text) as { mcpServers?: Record<string, { url?: unknown } | null> };
    return Object.values(mcpServers ?? {}).some((server) => server?.url === mcpUrl(port));
  } catch {
    return false;
  }
}

const HERE_ONLY = 'Claude Code is connected to the canvas in this folder only, by its .mcp.json';
/** What was looked at, since a connection made for one folder may be somewhere else. */
const NOT_YET =
  "not yet for every folder, nor in this folder's .mcp.json (one made with --scope local isn't looked for)";

const manualConnect = (claudeBin: string, port: number) => `Run: ${claudeBin} ${connectArgs(port).join(' ')}`;

/** For a server by this name that isn't the canvas's own as written here: the person's to take off. */
const reconnect = (claudeBin: string, port: number) =>
  `Run: ${claudeBin} mcp remove --scope user canvas && ${claudeBin} ${connectArgs(port).join(' ')}`;

/** What `claude mcp get` says of an entry with no headers, environment or sign-in of its own. */
const PLAIN = new Set(['Scope', 'Status', 'Issue', 'Type', 'URL']);

/**
 * The port of the `canvas` entry, where `claude mcp get canvas` shows it exactly as this command writes it: for every
 * folder, over http, at the canvas's address on this machine, and nothing added. Null for anything else.
 */
export function writtenPort(got: string): number | null {
  const lines = got
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line !== 'canvas:' && !line.startsWith('To remove this server'));
  const fields = new Map(
    lines.map((line): [string, string] => {
      const at = line.indexOf(':');
      return [line.slice(0, at), line.slice(at + 1).trim()];
    }),
  );
  if (![...fields.keys()].every((key) => PLAIN.has(key))) return null;
  if (!fields.get('Scope')?.startsWith('User config') || fields.get('Type') !== 'http') return null;
  const url = fields.get('URL') ?? '';
  const port = Number(/:(\d+)\//.exec(url)?.[1]);
  return url === mcpUrl(port) ? port : null;
}

const REMOVE = ['mcp', 'remove', '--scope', 'user', 'canvas'];
const why = ({ stderr }: CommandResult) => stderr.trim().slice(0, 300);

/** Take the canvas's own entry on port `old` off and add one for `port`; put the old one back if that fails. */
async function replaceConnection({ run, claudeBin }: Probes, base: Base, old: number, port: number): Promise<Check> {
  const removed = await run(claudeBin, REMOVE);
  if (removed.code !== 0) return { ...base, ok: false, detail: why(removed), fix: reconnect(claudeBin, port) };
  const added = await run(claudeBin, connectArgs(port));
  if (added.code === 0) {
    const told = `Replaced Claude Code's canvas connection: port ${old} is now port ${port}, for every folder`;
    return { ...base, ok: true, detail: `connected just now, in place of port ${old}`, told };
  }
  const failed = `port ${port} couldn't be connected (${why(added)})`;
  if ((await run(claudeBin, connectArgs(old))).code === 0) {
    const detail = `${failed}, so the connection on port ${old} was put back`;
    return { ...base, ok: false, detail, fix: reconnect(claudeBin, port) };
  }
  const detail =
    `${failed}, and the connection on port ${old}, taken off to make room, couldn't be put back. ` +
    `To put it back: ${claudeBin} ${connectArgs(old).join(' ')}`;
  return { ...base, ok: false, detail, fix: manualConnect(claudeBin, port) };
}

/** Add the connection. Claude keeps one server of a name, so the canvas's own on another port is replaced. */
async function connect(probes: Probes, base: Base, port: number): Promise<Check> {
  const { run, claudeBin } = probes;
  const added = await run(claudeBin, connectArgs(port));
  if (added.code === 0) {
    const told = 'Connected Claude Code to the canvas, for every folder';
    return { ...base, ok: true, detail: 'connected just now, for every folder', told };
  }
  if (!/already exists/.test(added.stderr))
    return { ...base, ok: false, detail: why(added), fix: manualConnect(claudeBin, port) };
  const old = writtenPort((await run(claudeBin, ['mcp', 'get', 'canvas'])).stdout);
  if (old !== null && old !== port) return replaceConnection(probes, base, old, port);
  return { ...base, ok: false, detail: why(added), fix: reconnect(claudeBin, port) };
}

/** Connect Claude to the canvas in every folder, unless it already is or this is only a look. */
export async function checkConnection(probes: Probes, port: number, change: boolean): Promise<Check> {
  const { run, claudeBin, folderServers } = probes;
  const name = 'Claude connected to the canvas';
  const base = { name, optional: true };
  const listed = await run(claudeBin, ['mcp', 'list']);
  if (listsCanvas(listed.stdout, port)) return { ...base, ok: true };
  if (namesCanvas(await folderServers(), port)) return { ...base, ok: true, told: HERE_ONLY };
  if (!change) return { ...base, ok: false, detail: NOT_YET, fix: manualConnect(claudeBin, port) };
  return connect(probes, base, port);
}

const NO_LOOK = "Claude can't check how its work looks";

/** Which piece is missing decides what to install: the package comes with the canvas's install, Chrome is the person's. */
export async function checkScreenshots({ screenshots, fromClone }: Probes): Promise<Check> {
  const base = { name: 'Screenshots (Chrome)', optional: true, short: 'Chrome' };
  const state = await screenshots();
  if (state === 'works') return { ...base, ok: true };
  if (state === 'no-package') {
    return {
      ...base,
      ok: false,
      detail: `${NO_LOOK}: the playwright-core package is missing`,
      fix: fromClone ? 'Run npm install in the canvas folder' : 'Install the canvas again, the way you installed it',
    };
  }
  return { ...base, ok: false, detail: `${NO_LOOK}: Google Chrome didn't start`, fix: 'Install Google Chrome' };
}

/** `canvas issues` runs `gh`, signed in. Nothing else does. */
export async function checkGitHub({ run, ghBin, whyPassedOver }: Probes): Promise<Check> {
  const base = { name: 'GitHub CLI (gh)', optional: true };
  const installed = await run(ghBin, ['--version']);
  if (installed.code !== 0) {
    const only = whyPassedOver('gh');
    if (only) return { ...base, ok: false, extra: true, told: only };
    return {
      ...base,
      ok: false,
      // Only someone who pulls a published board's comments needs it.
      extra: true,
      detail: "canvas issues can't pull comments back",
      fix: 'Install gh from https://cli.github.com',
    };
  }
  const status = await run(ghBin, ['auth', 'status']);
  if (status.code === 0) return { ...base, ok: true };
  return {
    ...base,
    ok: false,
    detail: "not signed in, so canvas issues can't pull comments back",
    fix: 'Run: gh auth login',
  };
}

/** It holds Claude's commands, so it matters only to someone with Claude Code. */
async function checkSandbox({ whyNoSandbox }: Probes, hasClaude: boolean): Promise<Check> {
  const why = await whyNoSandbox();
  const name = "Sandbox for Claude's commands";
  return { name, ok: !why, optional: true, extra: !hasClaude, ...(why && { detail: why }) };
}

/** A port in use may well be a canvas already running, so this only says so. */
export async function checkPorts({ portsInUse }: Probes, port: number): Promise<Check> {
  const used = await portsInUse([port, port + 1, port + 2]);
  const base = { name: `Ports ${port}–${port + 2}`, optional: true };
  if (!used.length) return { ...base, ok: true, detail: 'free' };
  return {
    ...base,
    ok: false,
    detail: `${used.join(', ')} in use, perhaps by a canvas already running`,
    fix: `If it isn't one, pick others: canvas setup --port ${port + 10}, then canvas --port ${port + 10}`,
  };
}

function checkOtherAgents(found: string[], { whyPassedOver }: Probes): Check {
  const only = [whyPassedOver('codex'), whyPassedOver('devin')].filter((why) => why !== null);
  const detail = [found.join(', ') || 'none, which is fine', ...only].join('. ');
  return { name: 'Other agents', ok: true, optional: true, extra: true, detail };
}

/** Everything, in the order it's worth reading. */
export async function runChecks(probes: Probes, port: number, change: boolean): Promise<Check[]> {
  const others = await probes.otherAgents();
  const claude = await checkClaude(probes, others);
  const installed = claude[0].ok;
  return [
    checkNode(probes.nodeVersion),
    ...claude,
    ...(installed ? [await checkConnection(probes, port, change)] : []),
    await checkScreenshots(probes),
    await checkSandbox(probes, installed),
    await checkGitHub(probes),
    await checkPorts(probes, port),
    checkOtherAgents(others, probes),
  ];
}

const line = ({ name, ok, optional, detail, fix, told }: Check) => {
  const mark = ok ? '✓' : optional ? '–' : '✗';
  const said = `  ${mark} ${told ?? `${name}${detail ? `: ${detail}` : ''}`}`;
  return fix ? `${said}\n      ${fix}` : said;
};

/** What works in one line, then what changed just now, then what needs doing. */
function brief(checks: Check[]): string[] {
  const works = checks.filter((c) => c.ok && c.short).map((c) => c.short);
  const changed = checks.filter((c) => c.ok && c.told);
  const wrong = checks.filter((c) => !c.ok && !c.extra);
  return [...(works.length ? [`  ✓ ${works.join(', ')}`] : []), ...changed.map(line), ...wrong.map(line)];
}

export interface Said {
  /** Every check on a line of its own. */
  all?: boolean;
  /** Setup was run in an app's folder. */
  inApp?: boolean;
}

/** What the person reads, ending with what to do next. */
export function report(checks: Check[], port: number, { all, inApp }: Said = {}): { text: string; ok: boolean } {
  const ok = checks.every((c) => c.ok || c.optional);
  const run = `canvas${port === 4400 ? '' : ` --port ${port}`}`;
  const ready = inApp ? `Ready. Run: ${run}` : `Ready. In your app's folder, run: ${run}`;
  const next = ok ? ready : 'Fix what has a ✗ and run this again.';
  const lines = all ? checks.map(line) : brief(checks);
  return { text: `\n${lines.join('\n')}\n\n${next}\n`, ok };
}
