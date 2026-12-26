import { spawn } from 'node:child_process';
import net from 'node:net';
import { findOtherAgents } from '../agents/find.ts';
import { whyNoSandbox } from '../claude/installed.ts';
import { parseCommand, portProblem } from '../cliArgs.ts';
import { isClone } from '../install.ts';
import { ghBin } from '../issues/gh.ts';
import { BROWSER } from '../screenshot.ts';
import { type CommandResult, type Probes, report, runChecks, type ScreenshotState } from './checks.ts';

const USAGE = `Usage: canvas setup [--check] [--port 4400]

Checks this machine has what the canvas needs, says how to fix what's missing, and connects
Claude Code to the canvas for every folder.

      --check    Only look: change nothing
      --port     The port you'll run the canvas on. Default: 4400
`;

/** Long enough for `claude mcp list`, which checks on each server. */
const COMMAND_TIMEOUT = 60_000;

function run(bin: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMAND_TIMEOUT });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => {
      stdout += c;
    });
    child.stderr.on('data', (c: Buffer) => {
      stderr += c;
    });
    child.on('error', (err) => resolve({ code: null, stdout, stderr: err.message }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function screenshots(): Promise<ScreenshotState> {
  const playwright = await import('playwright-core').catch(() => null);
  if (!playwright) return 'no-package';
  try {
    const browser = await playwright.chromium.launch(BROWSER);
    await browser.close();
    return 'works';
  } catch {
    return 'no-chrome';
  }
}

const portInUse = (port: number) =>
  new Promise<boolean>((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(true));
    probe.listen(port, () => probe.close(() => resolve(false)));
  });

const probes: Omit<Probes, 'fromClone'> = {
  nodeVersion: process.version,
  claudeBin: process.env.CANVAS_CLAUDE_BIN ?? 'claude',
  ghBin: ghBin(),
  run,
  screenshots,
  whyNoSandbox: () => whyNoSandbox(),
  portsInUse: async (ports) => {
    const used = await Promise.all(ports.map(portInUse));
    return ports.filter((_, i) => used[i]);
  },
  otherAgents: async () => (await findOtherAgents()).map((a) => a.name),
};

/** `canvas setup`. Returns the exit code. */
export async function runSetup(argv: string[]): Promise<number> {
  const parsed = parseCommand(
    {
      args: argv,
      options: {
        check: { type: 'boolean', default: false },
        port: { type: 'string', default: '4400' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    },
    'See canvas setup --help.',
  );
  if ('problem' in parsed) {
    process.stderr.write(`${parsed.problem}\n`);
    return 1;
  }
  const { values } = parsed;
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const bad = portProblem({ port: values.port });
  if (bad) {
    process.stderr.write(`${bad}\n`);
    return 1;
  }
  const port = Number(values.port);
  const { text, ok } = report(await runChecks({ ...probes, fromClone: await isClone() }, port, !values.check), port);
  process.stdout.write(text);
  return ok ? 0 : 1;
}
