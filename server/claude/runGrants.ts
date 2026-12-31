import path from 'node:path';
import { COMMAND_SCOPE } from '../../src/shared/claude.ts';
import { isOrdinary, plainFile } from './fileChanges.ts';
import { realPath } from './realPath.ts';
import { installs, namesWhatRuns, runsOutside } from './runsOutside.ts';

type Input = Record<string, unknown>;

/** What a yes for the rest of a run would cover: a kind of change in one folder, or every shell command. */
export interface Grant {
  /** What two requests share when one is covered by the other's yes. */
  key: string;
  /** In words, for the button's explanation. */
  scope: string;
}

/** The shell tool, the only one whose yes covers more than one folder. */
const SHELL_TOOL = 'Bash';

/** Whether it covers commands, any of which can write any file. */
export const coversCommands = (grant: Grant): boolean => grant.key === SHELL_TOOL;

/**
 * A command's yes for the rest of a run: every later `Bash` command, whatever it says. Only offered where commands run
 * in Claude Code's sandbox (`sandboxed`), which keeps secrets from them and sends anything reaching the network, or
 * leaving the sandbox, to the permission tool as a request of its own (some other tool than `Bash`) that still asks
 * every time. A request that names an address or asks to leave the sandbox isn't a plain command: no grant either, nor
 * is one that names a file that runs outside the sandbox, or changes packages (`installs`), which always asks by itself.
 */
function commandGrant(input: Input, sandboxed: boolean): Grant | null {
  if (!sandboxed || typeof input.command !== 'string') return null;
  if ('url' in input || 'host' in input || 'changes' in input || input.dangerouslyDisableSandbox) return null;
  if (namesWhatRuns(input.command) || installs(input.command)) return null;
  return { key: SHELL_TOOL, scope: COMMAND_SCOPE };
}

/**
 * What a yes "for this run" would cover for this request, or null when it can't be kept. A plain change to an ordinary
 * file of the project keeps the same tool in the same folder, so allowing `Edit` on `src/Card.tsx` covers `Edit` on
 * `src/Button.tsx` and nothing else. A plain change is one file edited or made, never moved, deleted or one of several;
 * an ordinary file isn't outside the project, reached through a link of either kind, hidden or in a hidden folder, or
 * one that is run or installed from. A shell command keeps every later command, but only where `sandboxed`. A fetch, a
 * search, a request to reach the network and anything unknown never keep one, and the two kinds never cover each other.
 */
export function grantFor(tool: string, input: Input, root: string, sandboxed = false): Grant | null {
  if (tool === SHELL_TOOL) return commandGrant(input, sandboxed);
  const named = plainFile(tool, input);
  if (!named) return null;
  const file = path.resolve(root, named);
  const realRoot = realPath(root) ?? root;
  const real = realPath(file);
  const relative = path.relative(realRoot, real ?? '');
  // Inside the project, and not by way of a link.
  if (!real || !relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  if (real !== path.join(realRoot, path.relative(root, file))) return null;
  if (!isOrdinary(real)) return null;
  const parts = relative.split(path.sep);
  const name = parts[parts.length - 1];
  if (parts.some((p) => p.startsWith('.') || p.toLowerCase() === 'node_modules')) return null;
  if (runsOutside(name)) return null;
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '.';
  return {
    key: `${tool}\0${folder}`,
    scope: `${tool} on files in ${folder === '.' ? 'the project’s top folder' : folder}`,
  };
}

/** The yeses kept for the run in progress: in memory, gone when it ends, and never read or written anywhere. */
export class RunGrants {
  private readonly kept = new Set<string>();

  covers(grant: Grant | null): boolean {
    return !!grant && this.kept.has(grant.key);
  }

  keep(grant: Grant): void {
    this.kept.add(grant.key);
  }

  clear(): void {
    this.kept.clear();
  }
}
