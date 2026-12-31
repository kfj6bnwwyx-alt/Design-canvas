import { startTool } from '../tools.ts';

/** A command that hangs when asked this much isn't one to use. */
const CHECK_TIMEOUT = 10_000;

/** Whether a command runs and says all's well. */
export function commandSucceeds(bin: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = startTool(bin, args, { stdio: 'ignore', timeout: CHECK_TIMEOUT });
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}
