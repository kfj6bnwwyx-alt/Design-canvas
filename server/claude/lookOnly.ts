// A run that was asked only to look: nobody here said what they want, so its request is the canvas's own words, about a
// thread whose last word is from someone outside (threadPrompt.ts). What it reads could talk it into anything, so it
// isn't given what changes something, and what it asks for all the same is refused without a card, since a card is
// something the outsider would have put in front of the person. Whatever isn't named here as reading is refused.

import path from 'node:path';
import type { AskRequest } from '../../src/shared/claude.ts';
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

const isSecret = (file: string): boolean =>
  file.split(path.sep).some((part) => SECRET_FILES.some((glob) => matchesName(glob, part)));

/** Whether a path is in the project and names no file that holds secrets. */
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

/** Whether a pattern can only name files under the place it's looked for in. */
const staysDown = (pattern: unknown): boolean =>
  pattern === undefined || (typeof pattern === 'string' && !path.isAbsolute(pattern) && !goesUp(pattern));

/**
 * Whether a request is to read the project's files and nothing more: a tool known for that, given nothing it doesn't
 * take. It has a yes, since nobody is asked; reading anywhere else is refused.
 */
export function readsProject(tool: string, input: Input, root: string): boolean {
  if (!Object.hasOwn(READS, tool)) return false;
  const { takes, place, needsPlace, files } = READS[tool];
  if (Object.keys(input).some((key) => !takes.includes(key))) return false;
  if (files && !staysDown(input[files])) return false;
  const file = input[place];
  if (file === undefined) return !needsPlace;
  return typeof file === 'string' && isReadable(root, file);
}
