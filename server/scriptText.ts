import fs from 'node:fs/promises';
import path from 'node:path';

const RUNNERS: [lockfile: string, runner: string][] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
];

/** Past this, nobody reads what they're about to run, so it isn't offered. */
const MAX_SCRIPT = 2000;

/**
 * What the script and its `pre` and `post` steps run, for the person to read before saying go. Spaces, line breaks and
 * characters that don't show could otherwise hide the end of it.
 */
export function scriptText(scripts: Record<string, unknown>, script: string): string | null {
  const steps = [`pre${script}`, script, `post${script}`].map((name) => scripts[name]);
  const text = steps
    .filter((step) => typeof step === 'string')
    .join(' && ')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim();
  return text.length > MAX_SCRIPT ? null : text;
}

/** The package manager the project's lockfile names; npm without one. */
export async function runnerOf(root: string): Promise<string> {
  for (const [lockfile, runner] of RUNNERS) {
    const found = await fs.access(path.join(root, lockfile)).then(
      () => true,
      () => false,
    );
    if (found) return runner;
  }
  return 'npm';
}
