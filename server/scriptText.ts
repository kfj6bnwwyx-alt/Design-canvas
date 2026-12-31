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

/** How many calls from one script to another are followed. */
const MAX_DEPTH = 3;

const UNSHOWN = 'it calls further scripts, not shown';

/** `npm run x`, `pnpm x`, `yarn run x`: the runner, its flags, `run` if said, and the name. */
const CALL =
  /(?<![\w./-])(npm|pnpm|yarn|bun)((?:\s+-[\w-]+(?:=\S+)?)*)(\s+run(?:-script)?(?:\s+-[\w-]+(?:=\S+)?)*)?\s+([A-Za-z0-9_][\w:.@/-]*)/g;
/** Flags that send the call to another package, whose scripts these aren't. */
const ELSEWHERE = /\s(?:--prefix|--filter|--cwd|--dir|--workspace|-C|-F|-w)(?![\w-])/;
/** Without `run`, `npm` runs only these as scripts, and the others run these names as commands of their own. */
const NPM_BARE = new Set(['start', 'test', 'stop', 'restart']);
const OWN_COMMANDS = new Set(['add', 'ci', 'dlx', 'exec', 'i', 'install', 'link', 'remove', 'update']);

/** The names of this package's scripts that `text` runs. */
function called(scripts: Record<string, unknown>, text: string): string[] {
  const names = [...text.matchAll(CALL)].map(([, runner, flags, run = '', name]) => {
    if (ELSEWHERE.test(flags + run)) return null;
    if (run) return name;
    return (runner === 'npm' ? NPM_BARE.has(name) : !OWN_COMMANDS.has(name)) ? name : null;
  });
  return names.filter((name): name is string => name !== null && typeof scripts[name] === 'string');
}

/** A script and its `pre` and `post` steps, on one line with nothing hidden in it. */
function steps(scripts: Record<string, unknown>, script: string): string {
  return [`pre${script}`, script, `post${script}`]
    .map((name) => scripts[name])
    .filter((step) => typeof step === 'string')
    .join(' && ')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim();
}

/** What each script that `text` calls runs, each once, nearest first; and whether some were left out. */
function calls(scripts: Record<string, unknown>, script: string, text: string) {
  const seen = new Set([script]);
  const shown: string[] = [];
  let level = [text];
  let room = MAX_SCRIPT;
  for (let depth = 0; level.length; depth++) {
    const names = [...new Set(level.flatMap((t) => called(scripts, t)))].filter((n) => !seen.has(n));
    // Past what is shown, nothing of it is, and so none of it is gone through.
    if (room < 0) return { shown: [], more: true };
    if (depth === MAX_DEPTH) return { shown, more: names.length > 0 };
    level = names.map((name) => {
      seen.add(name);
      const runs = steps(scripts, name);
      room -= runs.length;
      shown.push(`${name} runs: ${runs}`);
      return runs;
    });
  }
  return { shown, more: false };
}

/**
 * What the script, its `pre` and `post` steps and the scripts of the package they call run, for the person to read
 * before saying go: read as text from package.json, never run. Spaces, line breaks and characters that don't show could
 * otherwise hide the end of it. Null when the script itself is too long; what it calls is left out if that is.
 */
export function scriptText(scripts: Record<string, unknown>, script: string): string | null {
  const text = steps(scripts, script);
  if (text.length > MAX_SCRIPT) return null;
  const { shown, more } = calls(scripts, script, text);
  const whole = [text, ...shown, ...(more ? [UNSHOWN] : [])].join('; ');
  return whole.length > MAX_SCRIPT ? `${text}; ${UNSHOWN}` : whole;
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
