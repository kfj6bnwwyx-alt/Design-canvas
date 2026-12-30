import { MCP_PATH } from '../mcp.ts';

/** One thing a machine needs. An optional one only costs a feature. */
export interface Check {
  name: string;
  ok: boolean;
  /** What's wrong, or what's there. */
  detail?: string;
  /** What to do about it. */
  fix?: string;
  optional?: boolean;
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
}

const MIN_NODE = 22;
const INSTALL_CLAUDE = 'Install Claude Code from https://claude.com/claude-code';
const WITHOUT_CLAUDE = "Claude from your own Claude Code session won't work; Claude from the board still does";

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
    ? { name: 'Node', ok: true, detail: version }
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

async function checkClaude({ run, claudeBin }: Probes): Promise<Check[]> {
  const installed = await run(claudeBin, ['--version']);
  if (installed.code !== 0) {
    return [
      { name: 'Claude Code', ok: false, optional: true, detail: `not found. ${WITHOUT_CLAUDE}`, fix: INSTALL_CLAUDE },
    ];
  }
  const status = await run(claudeBin, ['auth', 'status', '--json']);
  return [
    { name: 'Claude Code', ok: true, detail: installed.stdout.trim() },
    isSignedIn(status.stdout)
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

const manualConnect = (claudeBin: string, port: number) => `Run: ${claudeBin} ${connectArgs(port).join(' ')}`;

/** Connect Claude to the canvas in every folder, unless it already is or this is only a look. */
export async function checkConnection({ run, claudeBin }: Probes, port: number, change: boolean): Promise<Check> {
  const name = 'Claude connected to the canvas';
  const base = { name, optional: true };
  const listed = await run(claudeBin, ['mcp', 'list']);
  if (listsCanvas(listed.stdout, port)) return { ...base, ok: true };
  if (!change) return { ...base, ok: false, detail: 'not yet', fix: manualConnect(claudeBin, port) };
  const added = await run(claudeBin, connectArgs(port));
  if (added.code === 0) return { ...base, ok: true, detail: 'connected just now, for every folder' };
  return { ...base, ok: false, detail: added.stderr.trim().slice(0, 300), fix: manualConnect(claudeBin, port) };
}

const NO_LOOK = "Claude can't check how its work looks";

/** Which piece is missing decides what to install: the package comes with the canvas's install, Chrome is the person's. */
export async function checkScreenshots({ screenshots, fromClone }: Probes): Promise<Check> {
  const base = { name: 'Screenshots (Chrome)', optional: true };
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
export async function checkGitHub({ run, ghBin }: Probes): Promise<Check> {
  const base = { name: 'GitHub CLI (gh)', optional: true };
  const installed = await run(ghBin, ['--version']);
  if (installed.code !== 0) {
    return {
      ...base,
      ok: false,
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

async function checkSandbox({ whyNoSandbox }: Probes): Promise<Check> {
  const why = await whyNoSandbox();
  return { name: "Sandbox for Claude's commands", ok: !why, optional: true, ...(why && { detail: why }) };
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

async function checkOtherAgents({ otherAgents }: Probes): Promise<Check> {
  const found = await otherAgents();
  return { name: 'Other agents', ok: true, optional: true, detail: found.join(', ') || 'none, which is fine' };
}

/** Everything, in the order it's worth reading. */
export async function runChecks(probes: Probes, port: number, change: boolean): Promise<Check[]> {
  const claude = await checkClaude(probes);
  const installed = claude[0].ok;
  return [
    checkNode(probes.nodeVersion),
    ...claude,
    ...(installed ? [await checkConnection(probes, port, change)] : []),
    await checkScreenshots(probes),
    await checkSandbox(probes),
    await checkGitHub(probes),
    await checkPorts(probes, port),
    await checkOtherAgents(probes),
  ];
}

const line = ({ name, ok, optional, detail, fix }: Check) => {
  const mark = ok ? '✓' : optional ? '–' : '✗';
  const said = `  ${mark} ${name}${detail ? `: ${detail}` : ''}`;
  return fix ? `${said}\n      ${fix}` : said;
};

/** What the person reads, ending with what to do next. */
export function report(checks: Check[], port: number): { text: string; ok: boolean } {
  const ok = checks.every((c) => c.ok || c.optional);
  const portFlag = port === 4400 ? '' : ` --port ${port}`;
  const next = ok
    ? `Ready. Start your app, then in its folder:\n\n  canvas --target http://localhost:5173${portFlag}\n`
    : 'Fix what has a ✗ and run this again.\n';
  return { text: `\n${checks.map(line).join('\n')}\n\n${next}`, ok };
}
