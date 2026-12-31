// A command that a yes couldn't make work, as the person sees it in the conversation and as the agent is told of it.

import fs from 'node:fs';
import path from 'node:path';
import type { Refused, RefusedCommand } from '../../src/shared/claude.ts';
import { isObject } from '../../src/shared/guards.ts';
import { isBuildFolder } from '../../src/shared/looksGenerated.ts';
import { cantRun } from './cantRun.ts';
import { named, saidIn } from './cardNotes.ts';
import { withHiddenShown } from './changeShown.ts';
import { plainCommand } from './plainCommand.ts';

type Input = Record<string, unknown>;

/** Longer than this isn't read here, so it asks, as whatever isn't certain does. */
const MAX_COMMAND = 2000;

const DONT =
  "The person has been shown the command, to run themselves. Don't try another way, don't edit package.json for it, and don't import a package that isn't installed.";

/** What the agent is told. Codex can only be told in its prompt (`CANT_INSTALL`). */
export const TOLD: Record<Refused, string> = {
  packages: `Packages can't be installed or changed from the canvas. ${DONT} Say what you'd do once it's there.`,
  git: "Branches and git's settings can't be changed from the canvas. The person has been shown the command, to run themselves. Don't try another way; work on the files as they are.",
  network:
    "Commands have no network here. The person has been shown the command, to run themselves. Don't try another way.",
};

const MAX_LINES = 12;
const MAX_SHOWN = 600;

/** The agent's command as it is, or its beginning, said to be only that. */
function asGiven(command: string): Pick<RefusedCommand, 'text' | 'cut'> {
  const text = withHiddenShown(command.trim());
  const shown = text.split('\n').slice(0, MAX_LINES).join('\n').slice(0, MAX_SHOWN);
  return shown === text ? { text } : { text: shown, cut: true };
}

/** A folder of the project's own that a command could be offered for: there, no link, and not one a tool or a build made. */
function isOwnFolder(root: string, folder: string): boolean {
  const parts = folder.split('/');
  if (!/^[\w@./-]{1,80}$/.test(folder) || parts.some((p) => p.startsWith('.') || p === 'node_modules')) return false;
  if (parts.some((_, i) => isBuildFolder(parts.slice(0, i + 1).join('/')))) return false;
  try {
    return fs.realpathSync(path.join(root, folder)) === path.join(fs.realpathSync(root), folder);
  } catch {
    return false;
  }
}

/** The command for the person, or null for a request that a yes could make work. */
export function refusalOf(tool: string, input: Input, root: string): RefusedCommand | null {
  const { command, cwd } = input;
  if (tool !== 'Bash' || typeof command !== 'string' || command.length > MAX_COMMAND) return null;
  const from = typeof cwd === 'string' ? path.resolve(root, cwd) : root;
  const isThere = (name: string) => fs.existsSync(path.resolve(from, name));
  // Only Codex says this of a command, and its sandbox has no network whatever is answered.
  const why = isObject(input.network) ? 'network' : cantRun(command, isThere);
  if (!why) return null;
  const folder = path.relative(root, from);
  const plain = why !== 'network' && (!folder || isOwnFolder(root, folder)) ? plainCommand(command, isThere) : null;
  const says = saidIn(input);
  return {
    kind: 'refused',
    ...(plain ? { text: plain, copy: true } : asGiven(command)),
    why,
    ...(folder && { in: named(folder) }),
    ...(says && { says }),
  };
}
