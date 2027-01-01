// A run that was asked only to look: nobody here said what they want, so its request is the canvas's own words, about a
// thread whose last word is from someone outside (threadPrompt.ts). What it reads could talk it into anything, so it
// isn't given what changes something, and what it asks for all the same is refused without a card, since a card is
// something the outsider would have put in front of the person. Whatever isn't named here as reading is refused.

import path from 'node:path';
import type { AskRequest } from '../../src/shared/claude.ts';
import { LOCAL_FILES } from '../ownFile.ts';
import { matchesName } from './denyPatterns.ts';
import { goesUp } from './fileChanges.ts';
import { realPath } from './realPath.ts';
import { SECRET_FILES } from './secretFiles.ts';
import { didntHappen } from './stream.ts';

type Input = Record<string, unknown>;

/** What it is told of anything but reading. */
export const LOOKING_ONLY =
  'This run was asked only to look, so it may not do that. Do not try another way; say in your reply what you suggest.';

/** What a run that only looks was started on. */
export interface Look {
  /** The one thread it may answer in. */
  thread: string;
}

/** What a request is only to look at; undefined for one in somebody's own words, which may do what any run may. */
export const lookIn = (request: AskRequest | undefined): Look | undefined =>
  request?.thread?.look && { thread: request.thread.id };

/** The line in the run's own conversation for what it was refused, by what that would have been (`describeTool`). */
export const refusedLine = (what: string): string => `${didntHappen(what)} (asked only to look)`;

/**
 * Every tool the canvas serves, and whether a run that only looks gets it, with why not. One that isn't here isn't
 * served to it, and `server/mcp.test.ts` fails until it's been put in one list or the other.
 */
export const LOOK_TOOLS: Record<string, true | string> = {
  list_comments: true,
  list_components: true,
  list_docs: true,
  list_screens: true,
  list_stories: true,
  read_doc: true,
  get_board_notes: true,
  resolve_name: true,
  /** A line on the board that fades, about its own work. */
  set_status: true,
  /** Both only in its own thread (`held` in commentTools.ts). A suggestion is a preview the person checks and sends. */
  reply_to_comment: true,
  suggest_edits: true,
  get_pending_edits: 'takes the edits and threads it is given, so that nobody else starts on them',
  mark_applied: 'changes what an edit is said to be',
  mark_failed: 'changes what an edit is said to be',
  resolve_comment: 'closes a thread',
  screenshot_page: 'loads a page of the app, which the words it reads could choose',
  add_screen: 'changes the board, and loads a page',
  add_screens: 'changes the board, and loads pages',
  remove_screen: 'changes the board',
  arrange_screens: 'changes the board',
  add_note: 'changes the board',
  add_heading: 'changes the board',
  draw_line: 'changes the board',
  remove_line: 'changes the board',
  propose_variant: 'puts a screen on the board',
  draft_screen: 'writes a draft, and can read a page of the app',
  promote_draft: 'changes a draft and what the board shows',
  write_doc: 'writes a document',
  rename_doc: 'renames a document',
};

/** Whether a tool of the canvas's own is for a run that only looks: only one named above as that. */
export const servedToLook = (tool: string): boolean => Object.hasOwn(LOOK_TOOLS, tool) && LOOK_TOOLS[tool] === true;

/** Claude Code's own tools that such a run is started with, and nothing else of them. */
export const LOOK_BUILT_IN = ['Read', 'Grep', 'Glob', 'ListMcpResourcesTool', 'ReadMcpResourceTool'];

/** Named again as refused, for a version that would offer one all the same. */
export const LOOK_REFUSED = [
  'Bash',
  'PowerShell',
  'Write',
  'Edit',
  'MultiEdit',
  'NotebookEdit',
  'WebFetch',
  'WebSearch',
  'Task',
  'Agent',
  'AskUserQuestion',
];

/** A tool that only reads: what it may be given, which of that is a place, and which says files by a pattern. */
interface Reads {
  takes: string[];
  place: string;
  needsPlace?: true;
  files?: string;
}

const READS: Record<string, Reads> = {
  Read: { takes: ['file_path', 'offset', 'limit', 'pages'], place: 'file_path', needsPlace: true },
  Grep: {
    takes: [
      ...['pattern', 'path', 'glob', 'type', 'output_mode', 'head_limit', 'offset', 'multiline'],
      ...['-A', '-B', '-C', '-i', '-n', 'context'],
    ],
    place: 'path',
    files: 'glob',
  },
  Glob: { takes: ['pattern', 'path'], place: 'path', files: 'pattern' },
};

/**
 * What is one person's rather than the project's, which an answer in a thread has no use for, and which goes in git with
 * the thread: a remote's address can hold a token, and the canvas's own files their conversation. As patterns.
 */
export const KEPT_FROM_LOOKING = [
  '.git/config',
  ...LOCAL_FILES.map((name) => `.canvas/${name.endsWith('/') ? `${name}**` : name}`),
];

const LOCAL_NAMES = LOCAL_FILES.map((name) => name.replace('/', ''));
const isLocal = (name: string): boolean => LOCAL_NAMES.some((glob) => matchesName(glob, name));

const isKept = (part: string, i: number, parts: string[]): boolean =>
  SECRET_FILES.some((glob) => matchesName(glob, part)) ||
  part.toLowerCase() === '.git' ||
  (parts[i - 1]?.toLowerCase() === '.canvas' && isLocal(part));

const isSecret = (file: string): boolean => file.split(path.sep).some(isKept);

/** The most a pattern may come to, written out. */
const MOST_PATTERNS = 64;

/** A pattern with its `{a,b}` written out, or null for one that comes to too many or whose brackets don't pair up. */
function writtenOut(pattern: string): string[] | null {
  const done: string[] = [];
  const left = [pattern];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    // The innermost, or at least one with none inside it.
    const start = next.lastIndexOf('{');
    const end = next.indexOf('}', start);
    if (start < 0) done.push(next);
    else if (end < 0) return null;
    else
      for (const one of next.slice(start + 1, end).split(','))
        left.push(next.slice(0, start) + one + next.slice(end + 1));
    if (done.length + left.length > MOST_PATTERNS) return null;
  }
  return done;
}

/** A name each of the kept ones could have. */
const KEPT_NAMES = [...SECRET_FILES, ...LOCAL_NAMES, '.git'].map((glob) => glob.replaceAll('*', 'x'));

/**
 * Whether part of a pattern is there to find a kept file. One that opens with `*` is wide, and Claude's own rules leave
 * those files out of what it finds (`toolFlags` in command.ts).
 */
function looksForKept(part: string): boolean {
  const said = part.replaceAll('\\', '');
  if ([...SECRET_FILES, ...LOCAL_NAMES].some((glob) => matchesName(glob, said))) return true;
  const plain = said.replace(/\[[^\]]*\]/g, '?');
  return !plain.startsWith('*') && KEPT_NAMES.some((name) => matchesName(plain, name));
}

/** Whether a path is in the project and names no file that is kept from such a run. */
function isOrdinaryIn(root: string, file: string | null): boolean {
  if (!file) return false;
  const inside = path.relative(root, file);
  return !path.isAbsolute(inside) && !goesUp(inside) && !isSecret(inside);
}

/** The same by the name it's given and by where that leads. */
function isReadable(root: string, file: string): boolean {
  const named = path.resolve(root, file);
  return !goesUp(file) && isOrdinaryIn(root, named) && isOrdinaryIn(root, realPath(named));
}

const leadsOut = (pattern: string): boolean => path.isAbsolute(pattern) || goesUp(pattern);

/** Whether a pattern can only name files under the place it's looked for in, and isn't after one that is kept. */
function isOrdinary(pattern: unknown): boolean {
  if (pattern === undefined) return true;
  if (typeof pattern !== 'string') return false;
  // Written out first: a choice in braces can be a place of its own (`{a,/etc/*}`), and so can one of a list.
  const every = writtenOut(pattern)?.flatMap((one) => one.split(/[,\s]/));
  return every?.every((one) => !leadsOut(one.replaceAll('\\', '')) && !one.split('/').some(looksForKept)) ?? false;
}

/**
 * Whether a request is to read the project's files and nothing more: a tool known for that, given nothing it doesn't
 * take. It has a yes, since nobody is asked; reading anywhere else is refused.
 */
export function readsProject(tool: string, input: Input, root: string): boolean {
  if (!Object.hasOwn(READS, tool)) return false;
  const { takes, place, needsPlace, files } = READS[tool];
  if (Object.keys(input).some((key) => !takes.includes(key))) return false;
  if (files && !isOrdinary(input[files])) return false;
  const file = input[place];
  if (file === undefined) return !needsPlace;
  return typeof file === 'string' && isReadable(root, file);
}
