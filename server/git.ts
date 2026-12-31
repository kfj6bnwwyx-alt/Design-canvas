import path from 'node:path';
import { startTool } from './tools.ts';

/**
 * Off for every command: what a repository's own config could have git run. A clone doesn't bring one, but a folder
 * handed over whole does. The commands below only read the config and run nothing of its; this is for one added later.
 */
const CAREFUL = ['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'];

/** What git prints about a folder, trimmed; null where there's nothing, no git, or it takes too long. */
export function gitSays(folder: string, args: string[], timeout = 10_000): Promise<string | null> {
  return new Promise((resolve) => {
    const child = startTool(process.env.CANVAS_GIT_BIN || 'git', [...CAREFUL, '-C', path.resolve(folder), ...args], {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout,
    });
    let said = '';
    child.stdout?.on('data', (c: Buffer) => {
      said += c;
    });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 ? said.trim() || null : null));
  });
}

/** The address of the project's `origin` remote, or null. */
export const gitOrigin = (project: string) => gitSays(project, ['remote', 'get-url', 'origin']);
