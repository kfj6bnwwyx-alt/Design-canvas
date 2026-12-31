import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findOtherAgents } from '../agents/find.ts';
import { whyNoSandbox } from '../claude/installed.ts';
import { parseCommand, portProblem } from '../cliArgs.ts';
import { findDevCommand } from '../devServer.ts';
import { isClone } from '../install.ts';
import { ghBin } from '../issues/gh.ts';
import { portInUse } from '../ports.ts';
import { browserOptions } from '../screenshot.ts';
import { startTool } from '../tools.ts';
import { type CommandResult, type Probes, report, runChecks, type ScreenshotState } from './checks.ts';

const USAGE = `Usage: canvas setup [--check] [--all] [--port 4400]

Checks this machine has what the canvas needs, says how to fix what's missing, and connects
Claude Code to the canvas for every folder.

      --check    Only look: change nothing
      --all      Say every check, those that only matter to some too (gh, other agents)
      --port     The port you'll run the canvas on. Default: 4400
`;

/** Long enough for `claude mcp list`, which checks on each server. */
const COMMAND_TIMEOUT = 60_000;

/**
 * Away from the project, whose settings an agent's command goes by where it stands: `claude mcp list` starts the servers
 * a folder's `.mcp.json` names once they're approved, and `claude auth status` may run what its settings give for a key.
 */
const awayFrom = () => (fs.existsSync(os.homedir()) ? os.homedir() : path.parse(process.cwd()).root);

function run(bin: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = startTool(bin, args, {
      cwd: awayFrom(),
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: COMMAND_TIMEOUT,
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (c: Buffer) => {
      stdout += c;
    });
    child.stderr?.on('data', (c: Buffer) => {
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
    const browser = await playwright.chromium.launch(browserOptions());
    await browser.close();
    return 'works';
  } catch {
    return 'no-chrome';
  }
}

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
        all: { type: 'boolean', default: false },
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
  const checks = await runChecks({ ...probes, fromClone: await isClone() }, port, !values.check);
  const inApp = !!(await findDevCommand(process.cwd()));
  const { text, ok } = report(checks, port, { all: values.all, inApp });
  process.stdout.write(text);
  return ok ? 0 : 1;
}
