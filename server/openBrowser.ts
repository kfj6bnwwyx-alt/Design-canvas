/** Opening the board in the person's own browser, when `canvas` is run by hand (server/bareStart.ts). */
import { startTool } from './tools.ts';

interface Child {
  on: (event: 'error', heard: (err: Error) => void) => unknown;
  unref: () => void;
}
type Spawn = (command: string, args: string[], options: { stdio: 'ignore'; detached: true }) => Child;

/** With the address as an argument and no shell. */
const OPENERS: Partial<Record<NodeJS.Platform, string>> = { darwin: 'open', linux: 'xdg-open' };

/**
 * Whether to open it: when `--open` says so, else only for `canvas` with no address run in a terminal. `--no-open`
 * says no whatever else is said.
 */
export function shouldOpen(asked: { open: boolean; noOpen: boolean; bare: boolean; terminal: boolean }): boolean {
  return !asked.noOpen && (asked.open || (asked.bare && asked.terminal));
}

/** Failing to is no error: the address is printed. */
export function openBrowser(url: string, platform = process.platform, run: Spawn = startTool): void {
  const command = OPENERS[platform];
  if (!command) return;
  try {
    const child = run(command, [url], { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Nothing to open it with.
  }
}
