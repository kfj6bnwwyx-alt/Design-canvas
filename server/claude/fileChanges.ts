// What a request would do to files, read from what a tool was given: every path it names and what happens to each.
// Claude's own file tools name one file and change it. Codex and Devin can also move, delete and add, several at once,
// which their adapters write out as `changes`, so that what needs no yes, what a yes covers, whose file it is and the
// card all go by the whole of it.

import fs from 'node:fs';
import { isObject } from '../../src/shared/guards.ts';
import { realPath } from './realPath.ts';

type Input = Record<string, unknown>;

const KINDS = ['edit', 'create', 'delete', 'move', 'folder', 'other'] as const;
/** `folder` is leave to change anything in one; `other` is anything that can't be told. */
type ChangeKind = (typeof KINDS)[number];

export interface FileChange {
  kind: ChangeKind;
  /** Null when it wasn't said, which nothing may take for harmless. */
  path: string | null;
  /** Where a move goes; null when that wasn't said. */
  to?: string | null;
  content?: string;
  old_string?: string;
  new_string?: string;
  edits?: unknown[];
}

/** The tools that change one file, whose plain changes a draft or a yes for the run can cover. */
const PLAIN_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);

/** Where each tool of Claude's that changes one file names it. */
const NAMED_IN: Record<string, string> = {
  Write: 'file_path',
  Edit: 'file_path',
  MultiEdit: 'file_path',
  NotebookEdit: 'notebook_path',
};

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const pathIn = (v: unknown) => str(v) || null;

/** The new text it carries, for the person to read. */
const textsIn = ({ content, old_string, new_string, edits }: Input) => ({
  ...(typeof content === 'string' && { content }),
  ...(typeof old_string === 'string' && { old_string }),
  ...(typeof new_string === 'string' && { new_string }),
  ...(Array.isArray(edits) && { edits }),
});

function listedChange(v: unknown): FileChange {
  const kind = isObject(v) && KINDS.find((k) => k === v.kind);
  if (!isObject(v) || !kind) return { kind: 'other', path: isObject(v) ? pathIn(v.path) : null };
  return { kind, path: pathIn(v.path), ...(kind === 'move' && { to: pathIn(v.to) }), ...textsIn(v) };
}

function ownChange(tool: string, input: Input): FileChange | null {
  const file = Object.hasOwn(NAMED_IN, tool) ? pathIn(input[NAMED_IN[tool]]) : null;
  if (!file) return null;
  const to = input.move_path ?? null;
  return { kind: 'edit', path: file, ...textsIn(input), ...(to !== null && { kind: 'move', to: pathIn(to) }) };
}

/** Everything a tool would do to files that it says; nothing for one that names none, or a command, which can do any. */
export function changesOf(tool: string, input: Input): FileChange[] {
  const own = ownChange(tool, input);
  const lists = (PLAIN_TOOLS.has(tool) || tool === 'Bash') && Array.isArray(input.changes);
  return [...(own ? [own] : []), ...(lists ? (input.changes as unknown[]).map(listedChange) : [])];
}

/** Changes as a tool's input. A plain change of one file is written as Claude's own `Edit` would be. */
export function asInput(changes: FileChange[]): Input {
  const [only] = changes;
  if (changes.length !== 1 || only.kind !== 'edit' || !only.path) return { changes };
  const { kind: _kind, path, to: _to, ...texts } = only;
  return { file_path: path, ...texts };
}

/** Every file a tool names as changed: both ends of a move. */
export const filesOf = (tool: string, input: Input): string[] =>
  changesOf(tool, input).flatMap(({ path, to }) => [path, to].filter((p): p is string => !!p));

/** The one file of a plain change: an edit of it, or making it, and nothing else in the same request. */
export function plainFile(tool: string, input: Input): string | null {
  const changes = changesOf(tool, input);
  if (!PLAIN_TOOLS.has(tool) || changes.length !== 1 || typeof input.command === 'string') return null;
  const [{ kind, path }] = changes;
  return kind === 'edit' || kind === 'create' ? path : null;
}

/** Whether a file has another name on the disk (a hard link), so that changing it changes that one too. */
export function hasOtherName(file: string): boolean {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.nlink > 1;
  } catch {
    return false;
  }
}

/** Whether a change reaches files it doesn't name: one that names none, leave for a folder, or a folder moved or deleted. */
export function reachesUnnamed({ kind, path, to }: FileChange, resolve: (file: string) => string): boolean {
  if (!path || to === null || kind === 'folder') return true;
  if (kind === 'edit' || kind === 'create') return false;
  try {
    return fs.statSync(realPath(resolve(path)) ?? resolve(path)).isDirectory();
  } catch {
    return false;
  }
}
