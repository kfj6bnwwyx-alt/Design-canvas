import { isObject } from '../../../src/shared/guards.ts';
import { asInput, type FileChange } from '../../claude/fileChanges.ts';
import type { RunEvent } from '../types.ts';

type Json = Record<string, unknown>;

/** Commands come wrapped in the shell they run under, which isn't worth a line in the panel. */
export function unwrapCommand(command: unknown): string {
  const text = typeof command === 'string' ? command : '';
  const wrapped = /^\S*\/?(?:ba|z)?sh -l?c '(.*)'$/s.exec(text);
  return wrapped ? wrapped[1].replaceAll(`'\\''`, `'`) : text;
}

const KIND_OF: Record<string, FileChange['kind']> = { add: 'create', delete: 'delete', update: 'edit' };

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

/** Keeps each item as it is now, for the request that only names it. */
export function noteItem(items: Map<string, Json>, method: string, params: Json): void {
  if (method === 'item/started' && isObject(params.item)) items.set(String(params.item.id), params.item);
  if (method === PATCH_UPDATED) {
    const id = String(params.itemId);
    items.set(id, { ...items.get(id), changes: params.changes });
  }
}

/** What one of Codex's notifications means for the panel. */
export function readCodexNotification(method: string, params: Json): RunEvent[] {
  if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
    return [{ type: 'text', text: params.delta }];
  }
  if (method === PATCH_UPDATED && typeof params.itemId === 'string') {
    const { tool, input } = fileChangeInput(params);
    return [{ type: 'tool', id: params.itemId, name: tool, input }];
  }
  const item = isObject(params.item) ? params.item : null;
  if (!item || typeof item.id !== 'string') return [];
  if (method === 'item/started') {
    const tool = toolOf(item, item.id);
    return tool ? [tool] : [];
  }
  if (method === 'item/completed' && TOOL_ITEMS.has(String(item.type))) {
    return [{ type: 'tool-result', id: item.id, failed: DIDNT_WORK.has(String(item.status)) }];
  }
  return [];
}

/**
 * What a file change would do: every file it names and what happens to each. `grantRoot` is the folder a request asks to
 * be allowed to write in from then on, which is more than the change itself.
 */
export function fileChangeInput(item: Json | undefined, grantRoot?: unknown): { tool: string; input: Json } {
  const listed = Array.isArray(item?.changes) ? item.changes.map(readChange) : [];
  const changes: FileChange[] = listed.length ? listed : [{ kind: 'other', path: null }];
  const root = grantRoot ?? null;
  if (root !== null) changes.push({ kind: 'folder', path: typeof root === 'string' ? root : null });
  return { tool: 'Edit', input: asInput(changes) };
}

/** Why a finished turn didn't work, or null if it did. */
export function turnFailure(params: Json): string | null {
  const turn = isObject(params.turn) ? params.turn : {};
  if (turn.status === 'completed') return null;
  if (turn.status === 'interrupted') return 'It was interrupted.';
  const error = isObject(turn.error) ? turn.error.message : null;
  return typeof error === 'string' && error ? error : 'Codex stopped with an error.';
}
