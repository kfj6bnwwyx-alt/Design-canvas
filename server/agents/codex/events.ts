import { isObject } from '../../../src/shared/guards.ts';
import { asInput, type FileChange } from '../../claude/fileChanges.ts';
import { anything, isNumber, isText, type Shape, type Unread, unreadIn, unreadShown } from '../knownShape.ts';
import { isPlainDiff, namesFiles } from '../patchText.ts';
import type { RunEvent } from '../types.ts';

type Json = Record<string, unknown>;

/** Commands come wrapped in the shell they run under, which isn't worth a line in the panel. */
export function unwrapCommand(command: unknown): string {
  const text = typeof command === 'string' ? command : '';
  const wrapped = /^\S*\/?(?:ba|z)?sh -l?c '(.*)'$/s.exec(text);
  return wrapped ? wrapped[1].replaceAll(`'\\''`, `'`) : text;
}

const KIND_OF: Record<string, FileChange['kind']> = { add: 'create', delete: 'delete', update: 'edit' };

/** All a file change has, in 0.179.0's types. Anything beyond it is shown and asked about. */
const ITEM: Shape = {
  type: isText,
  id: isText,
  status: isText,
  changes: [{ path: isText, kind: { type: isText, move_path: isText }, diff: isText }],
};

/** All a request for leave to make one has. */
const REQUEST: Shape = {
  threadId: isText,
  turnId: isText,
  itemId: isText,
  startedAtMs: isNumber,
  // Given for wanting more than usual ("extra write access"). It has a line of its own on the card, and always asks.
  reason: isText,
  grantRoot: anything,
};

/** An edit or new file whose text isn't only that, or isn't there. */
function unreadText({ kind, content = '' }: FileChange, i: number): Unread[] {
  const isPlain = kind === 'edit' ? isPlainDiff(content) : kind !== 'create' || !namesFiles(content);
  const value = content ? 'It says more than the changed lines of this one file.' : 'none shown';
  return isPlain ? [] : [{ at: `changes[${i}].diff`, value }];
}

/** One of a file change's changes, by its `PatchChangeKind`. What this doesn't know isn't taken for a plain edit. */
function readChange(change: unknown): FileChange {
  if (!isObject(change)) return { kind: 'other', path: null };
  const kind = isObject(change.kind) ? change.kind : {};
  const path = typeof change.path === 'string' ? change.path : null;
  const content = String(change.diff ?? '');
  const to = kind.move_path ?? null;
  if (to !== null) return { kind: 'move', path, to: typeof to === 'string' ? to : null, content };
  const known = typeof kind.type === 'string' && Object.hasOwn(KIND_OF, kind.type);
  return { kind: known ? KIND_OF[kind.type as string] : 'other', path, content };
}

/** A tool call as the panel knows them, from one of Codex's items; null for what isn't one. */
function toolOf(item: Json, id: string): RunEvent | null {
  if (item.type === 'commandExecution') {
    return { type: 'tool', id, name: 'Bash', input: { command: unwrapCommand(item.command) } };
  }
  if (item.type === 'fileChange') {
    const { tool, input } = fileChangeInput(item);
    return { type: 'tool', id, name: tool, input };
  }
  if (item.type === 'mcpToolCall' && typeof item.tool === 'string') {
    const input = isObject(item.arguments) ? item.arguments : {};
    return { type: 'tool', id, name: `mcp__${String(item.server)}__${item.tool}`, input };
  }
  return null;
}

const DIDNT_WORK = new Set(['failed', 'declined']);

const TOOL_ITEMS = new Set(['commandExecution', 'fileChange', 'mcpToolCall']);

/** A file change isn't the one it started as any more: this carries all of what it is now. */
const PATCH_UPDATED = 'item/fileChange/patchUpdated';

/** An item with what an update to its patch says: all of it but which item that is. */
function patched(item: Json | undefined, { threadId: _thread, turnId: _turn, itemId: _item, ...said }: Json): Json {
  return { ...item, ...said };
}

/** Keeps each item as it is now, for the request that only names it. */
export function noteItem(items: Map<string, Json>, method: string, params: Json): void {
  if (method === 'item/started' && isObject(params.item)) items.set(String(params.item.id), params.item);
  if (method === PATCH_UPDATED) {
    const id = String(params.itemId);
    items.set(id, patched(items.get(id), params));
  }
}

/** What one of Codex's notifications means for the panel. */
export function readCodexNotification(method: string, params: Json): RunEvent[] {
  if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
    return [{ type: 'text', text: params.delta }];
  }
  if (method === PATCH_UPDATED && typeof params.itemId === 'string') {
    const { tool, input } = fileChangeInput(patched({}, params));
    return [{ type: 'tool', id: params.itemId, name: tool, input }];
  }
  const item = isObject(params.item) ? params.item : null;
  if (!item || typeof item.id !== 'string') return [];
  if (method === 'item/started') {
    const tool = toolOf(item, item.id);
    return tool ? [tool] : [];
  }
  if (method === 'item/completed' && TOOL_ITEMS.has(String(item.type))) {
    const exited = item.status === 'failed' && typeof item.exitCode === 'number';
    return [
      { type: 'tool-result', id: item.id, failed: DIDNT_WORK.has(String(item.status)), ...(exited && { exited }) },
    ];
  }
  return [];
}

/**
 * What a file change would do: every file it names, what happens to each, and whatever else it or the request to make it
 * says. A request's `grantRoot` is the folder it asks to be allowed to write in from then on, which is more than the
 * change itself.
 */
export function fileChangeInput(item: Json | undefined, request: Json = {}): { tool: string; input: Json } {
  const listed = Array.isArray(item?.changes) ? item.changes.map(readChange) : [];
  const changes: FileChange[] = listed.length ? listed : [{ kind: 'other', path: null }];
  const root = request.grantRoot ?? null;
  if (root !== null) changes.push({ kind: 'folder', path: typeof root === 'string' ? root : null });
  const unread = [...unreadIn(item, ITEM), ...unreadIn(request, REQUEST), ...listed.flatMap(unreadText)];
  if (unread.length) changes.push({ kind: 'unread', path: null, content: unreadShown(unread) });
  const reason = request.reason ?? null;
  return { tool: 'Edit', input: { ...asInput(changes), ...(reason !== null && { reason: String(reason) }) } };
}

/** All a request to run a command has, in 0.179.0's types. */
const COMMAND: Shape = {
  threadId: isText,
  turnId: isText,
  itemId: isText,
  startedAtMs: isNumber,
  kind: isText,
  approvalId: anything,
  additionalPermissions: anything,
  command: isText,
  cwd: isText,
  reason: isText,
  // Where it runs: anywhere but this machine is for the card to say.
  environmentId: (v) => v === 'local',
  networkApprovalContext: { host: isText, protocol: isText },
  // Its own reading of the command, and rules it offers to keep, which the canvas's answer never takes up.
  commandActions: anything,
  proposedExecpolicyAmendment: anything,
  proposedNetworkPolicyAmendments: anything,
  availableDecisions: anything,
};

/**
 * A command as its card needs it, or null for one no card could be true to. A second ask about a command (`approvalId`)
 * is how Codex wants to try again without its sandbox, words for a terminal already open say nothing of what they do
 * there, and more access than the sandbox gives isn't something to grant from a panel.
 */
export function commandInput(params: Json): Json | null {
  const isPlain = (params.kind ?? 'command') === 'command' && (params.approvalId ?? null) === null;
  if (!isPlain || (params.additionalPermissions ?? null) !== null) return null;
  const { cwd, reason, networkApprovalContext: network } = params;
  return {
    command: unwrapCommand(params.command) || 'a command it did not name',
    ...(typeof cwd === 'string' && { cwd }),
    ...(typeof reason === 'string' && { reason }),
    ...(isObject(network) && { network }),
    // Under a name of its own, so that none can stand in for what the card goes by.
    ...Object.fromEntries(unreadIn(params, COMMAND).map(({ at, value }) => [`request.${at}`, value])),
  };
}

/** Why a finished turn didn't work, or null if it did. */
export function turnFailure(params: Json): string | null {
  const turn = isObject(params.turn) ? params.turn : {};
  if (turn.status === 'completed') return null;
  if (turn.status === 'interrupted') return 'It was interrupted.';
  const error = isObject(turn.error) ? turn.error.message : null;
  return typeof error === 'string' && error ? error : 'Codex stopped with an error.';
}
