// What a card says beside what would run or change (approvals.ts): the canvas's own lines, worked out from what the agent
// sent, and the agent's own words, kept apart so that they never read as the canvas's.

import path from 'node:path';
import type { Approval } from '../../src/shared/claude.ts';
import { isObject } from '../../src/shared/guards.ts';
import { clip } from '../../src/shared/text.ts';
import { withHiddenShown } from './changeShown.ts';
import { installs, namesWhatRuns } from './runsOutside.ts';

type Input = Record<string, unknown>;

/** As much of an agent's own words as a card shows: enough for a reason, and too little to push the command away. */
export const MAX_SAID = 300;
const MAX_NAME = 200;

const CHANGES_FILES = "A command can change your project's files, and your app runs them.";

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** A folder or a host as the agent gave it, on one line with nothing hidden. */
const named = (name: string) => withHiddenShown(clip(name, MAX_NAME)).replace(/\s+/g, ' ');

/** The agent's words on one line, without the characters that don't show or that turn the text around them. */
function saidIn({ reason, description }: Input): string | undefined {
  const words = [reason, description].find(isText)?.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim();
  return words ? clip(words, MAX_SAID) : undefined;
}

function folderNote(cwd: unknown, root: string): string | null {
  if (!isText(cwd)) return null;
  const from = path.relative(root, path.resolve(root, cwd));
  if (!from) return null;
  const isInside = from.split(path.sep)[0] !== '..' && !path.isAbsolute(from);
  return isInside ? `It runs in ${named(from)}.` : `It runs in ${named(cwd)}, outside the project.`;
}

/** Where a request would reach: Claude Code's own request to, or what Codex says of a command. */
function networkNote(tool: string, input: Input): string | null {
  const to = tool === 'SandboxNetworkAccess' ? input : input.network;
  if (!isObject(to)) return null;
  const host = isText(to.host) ? named(to.host) : 'a host it did not name';
  const port = typeof to.port === 'number' ? `:${to.port}` : '';
  return `It would reach ${host}${port} over the network${isText(to.protocol) ? ` (${named(to.protocol)})` : ''}.`;
}

/** Why a command is never let through by a yes for the run, nor offered one. */
function aloneNote(command: string): string | null {
  const what = namesWhatRuns(command);
  if (what) return `It names ${named(what)}, which is used outside the sandbox, so a yes covers this command only.`;
  const how = installs(command);
  return how && `It changes packages (${how}), which run outside the sandbox, so a yes covers this command only.`;
}

/** `keptForRun` is whether a yes for the rest of the run could be given to a command here at all. */
function commandNotes(input: Input, root: string, keptForRun: boolean): (string | null)[] {
  return [
    folderNote(input.cwd, root),
    input.run_in_background === true ? 'It keeps running in the background.' : null,
    input.dangerouslyDisableSandbox ? "It asked to leave the sandbox, which the canvas doesn't let it do." : null,
    CHANGES_FILES,
    keptForRun ? aloneNote(String(input.command)) : 'A yes covers this command only.',
  ];
}

/** The lines for a request's card; nothing for one with none. */
export function cardNotes(
  tool: string,
  input: Input,
  root: string,
  keptForRun: boolean,
): Pick<Approval, 'notes' | 'says'> {
  const isCommand = tool === 'Bash' && typeof input.command === 'string';
  const lines = [networkNote(tool, input), ...(isCommand ? commandNotes(input, root, keptForRun) : [])];
  const notes = lines.filter((line) => line !== null);
  const says = saidIn(input);
  return { ...(notes.length && { notes }), ...(says && { says }) };
}
