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

/** How setup finds things out, so that it can be tested without this machine. */
export interface Probes {
  nodeVersion: string;
  claudeBin: string;
  run: (bin: string, args: string[]) => Promise<CommandResult>;
  /** Whether a real Chrome starts for screenshots. */
  screenshotsWork: () => Promise<boolean>;
  /** Why commands in a run wouldn't be sandboxed here, or null. */
  whyNoSandbox: () => Promise<string | null>;
  /** The ports among these that something's already listening on. */
  portsInUse: (ports: number[]) => Promise<number[]>;
  otherAgents: () => Promise<string[]>;
}

const MIN_NODE = 20;
const INSTALL_CLAUDE = 'Install Claude Code from https://claude.com/claude-code';

export const mcpUrl = (port: number) => `http://localhost:${port}${MCP_PATH}`;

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

export async function checkClaude({ run, claudeBin }: Probes): Promise<Check[]> {
  const installed = await run(claudeBin, ['--version']);
  if (installed.code !== 0) {
    return [{ name: 'Claude Code', ok: false, detail: 'not found', fix: INSTALL_CLAUDE }];
  }
  const status = await run(claudeBin, ['auth', 'status', '--json']);
  return [
    { name: 'Claude Code', ok: true, detail: installed.stdout.trim() },
    isSignedIn(status.stdout)
      ? { name: 'Claude Code sign-in', ok: true }
      : { name: 'Claude Code sign-in', ok: false, detail: 'not signed in', fix: 'Run: claude auth login' },
  ];
}

/** `claude mcp list` names any server with this address, however it was added: by this command or by the plugin. */
export const listsCanvas = (listed: string, port: number) => listed.includes(mcpUrl(port));

const manualConnect = (claudeBin: string, port: number) => `Run: ${claudeBin} ${connectArgs(port).join(' ')}`;

/** Connect Claude to the canvas in every folder, unless it already is or this is only a look. */
export async function checkConnection({ run, claudeBin }: Probes, port: number, change: boolean): Promise<Check> {
  const name = 'Claude connected to the canvas';
  const listed = await run(claudeBin, ['mcp', 'list']);
  if (listsCanvas(listed.stdout, port)) return { name, ok: true };
  if (!change) return { name, ok: false, detail: 'not yet', fix: manualConnect(claudeBin, port) };
  const added = await run(claudeBin, connectArgs(port));
  if (added.code === 0) return { name, ok: true, detail: 'connected just now, for every folder' };
  return { name, ok: false, detail: added.stderr.trim().slice(0, 300), fix: manualConnect(claudeBin, port) };
}

export async function checkScreenshots({ screenshotsWork }: Probes): Promise<Check> {
  const base = { name: 'Screenshots (Chrome)', optional: true };
  return (await screenshotsWork())
    ? { ...base, ok: true }
    : { ...base, ok: false, detail: "Claude can't check how its work looks", fix: 'Install Google Chrome' };
}

export async function checkSandbox({ whyNoSandbox }: Probes): Promise<Check> {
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

export async function checkOtherAgents({ otherAgents }: Probes): Promise<Check> {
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
