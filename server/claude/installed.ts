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
