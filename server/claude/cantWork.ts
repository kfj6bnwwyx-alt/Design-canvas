// A command that a yes couldn't make work, as the person sees it in the conversation and as the agent is told of it.

import fs from 'node:fs';
import path from 'node:path';
import type { Refused, RefusedCommand } from '../../src/shared/claude.ts';
import { isObject } from '../../src/shared/guards.ts';
import { cantRun } from './cantRun.ts';
import { saidIn } from './cardNotes.ts';
import { withHiddenShown } from './changeShown.ts';

type Input = Record<string, unknown>;

/** Longer than this isn't something to copy into a terminal, so it asks, as whatever isn't certain does. */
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

function whyCant(input: Input, command: string, root: string): Refused | null {
  // Only Codex says this of a command, and its sandbox has no network whatever is answered.
  if (isObject(input.network)) return 'network';
  const from = typeof input.cwd === 'string' ? path.resolve(root, input.cwd) : root;
  return cantRun(command, (name) => fs.existsSync(path.resolve(from, name)));
}

/** The command for the person, or null for a request that a yes could make work. */
export function refusalOf(tool: string, input: Input, root: string): RefusedCommand | null {
  const { command } = input;
  if (tool !== 'Bash' || typeof command !== 'string' || command.length > MAX_COMMAND) return null;
  const why = whyCant(input, command, root);
  const says = saidIn(input);
  return why && { kind: 'refused', text: withHiddenShown(command), why, ...(says && { says }) };
}
