// What a card says beside what would run or change (approvals.ts): the canvas's own lines, worked out from what the agent
// sent, and the agent's own words, kept apart so that they never read as the canvas's.

import fs from 'node:fs';
import path from 'node:path';
import { type Approval, type CardNote, NETWORK_TOOL } from '../../src/shared/claude.ts';
import { isObject } from '../../src/shared/guards.ts';
import { clip } from '../../src/shared/text.ts';
import { withHiddenShown } from './changeShown.ts';

type Input = Record<string, unknown>;

/** As much of an agent's own words as a card shows: enough for a reason, and too little to push the command away. */
export const MAX_SAID = 300;
export const MAX_NAME = 80;

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** A folder or a host as the agent gave it, on one line with nothing hidden, for a place of its own beside a line. */
export const named = (name: string) => clip(withHiddenShown(name).replace(/\s+/g, ' '), MAX_NAME);

/**
 * The agent's words on one line, without the characters that don't show, that turn the text around them, that end the
 * quote they're shown in or that pile up over the line above.
 */
export function saidIn({ reason, description }: Input): string | undefined {
  const words = [reason, description]
    .filter(isText)
    .join(' ')
    .replace(/[\s\u2800\u115f\u1160\u3164\uffa0]+/g, ' ')
    .replace(/\p{C}/gu, '')
    .replace(/[“”„‟«»]/g, '"')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim();
  return words ? clip(words, MAX_SAID) : undefined;
}

function folderNote(cwd: unknown, root: string): CardNote | null {
  if (!isText(cwd)) return null;
  const at = path.resolve(root, cwd);
  const from = path.relative(root, at);
  if (!from) return null;
  if (!fs.existsSync(at)) return { text: "It runs in a folder that isn't there:", value: named(from) };
  const isInside = from.split(path.sep)[0] !== '..' && !path.isAbsolute(from);
  return isInside
    ? { text: 'It runs in the folder', value: named(from) }
    : { text: 'It runs outside the project, in', value: named(cwd) };
}

/** Where a request would reach, by Claude Code's own request to. */
function networkNote(tool: string, input: Input): CardNote | null {
  const to = tool === NETWORK_TOOL ? input : input.network;
  if (!isObject(to)) return null;
  if (!isText(to.host)) return { text: 'It would reach a host it did not name over the network.' };
  const port = typeof to.port === 'number' ? `:${to.port}` : '';
  const how = isText(to.protocol) ? ` (${to.protocol})` : '';
  return { text: 'Over the network, it would reach', value: named(`${to.host}${port}${how}`) };
}

/** What a yes means for a command here. */
export interface Means {
  /** A yes for the rest of the run can be given to it. */
  keptForRun: boolean;
  /** Commands run in a sandbox, whichever agent's. */
  confined: boolean;
}

const CONFINED = [
  "A command can change your project's files, and your app and its scripts run them.",
  "It can't install packages or change config files, even if you allow it.",
];
const FREE = ['No sandbox holds it back: it can change anything on this computer that you can.'];

function commandNotes(input: Input, root: string, { keptForRun, confined }: Means): (CardNote | null)[] {
  const lines = [
    input.run_in_background === true ? 'It keeps running in the background.' : null,
    confined && input.dangerouslyDisableSandbox
      ? "It asked to leave the sandbox, which the canvas doesn't let it do."
      : null,
    ...(confined ? CONFINED : FREE),
    keptForRun ? null : 'A yes covers this command only.',
  ];
  return [folderNote(input.cwd, root), ...lines.map((text) => (text === null ? null : { text }))];
}

/** The lines for a request's card; nothing for one with none. */
export function cardNotes(tool: string, input: Input, root: string, means: Means): Pick<Approval, 'notes' | 'says'> {
  const isCommand = tool === 'Bash' && typeof input.command === 'string';
  const lines = [networkNote(tool, input), ...(isCommand ? commandNotes(input, root, means) : [])];
  const notes = lines.filter((line) => line !== null);
  const says = saidIn(input);
  return { ...(notes.length && { notes }), ...(says && { says }) };
}
