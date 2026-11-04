import { spawn } from 'node:child_process';

const NOT_INSTALLED = "Claude Code isn't installed here. Install it and sign in, then restart the canvas.";

/** Whether the command runs at all. */
function commandWorks(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(bin, ['--version'], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}

/** Why the command can't be used, or null when it can. */
export async function whyNotInstalled(bin: string): Promise<string | null> {
  return (await commandWorks(bin)) ? null : NOT_INSTALLED;
}

const NO_SANDBOX =
  "This machine has no sandbox for Claude's commands, so a command could read a file like .env without asking. " +
  'On Linux, installing bubblewrap and socat gives it one.';

/** What Claude Code's sandbox needs, by platform; none means it has none there. */
const SANDBOX_NEEDS: Record<string, string[]> = { darwin: ['sandbox-exec'], linux: ['bwrap', 'socat'] };

const onPath = (bin: string) =>
  new Promise<boolean>((resolve) => {
    const child = spawn('which', [bin], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });

/** Why commands in a run wouldn't be sandboxed here, or null when they would. */
export async function whyNoSandbox(platform: string = process.platform, has = onPath): Promise<string | null> {
  const needs = SANDBOX_NEEDS[platform];
  if (!needs) return NO_SANDBOX;
  const found = await Promise.all(needs.map(has));
  return found.every(Boolean) ? null : NO_SANDBOX;
}
