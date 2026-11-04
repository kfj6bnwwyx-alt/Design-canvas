import { isObject } from '../../../src/shared/guards.ts';
import type { RunEvent } from '../types.ts';

type Json = Record<string, unknown>;

/** Commands come wrapped in the shell they run under, which isn't worth a line in the panel. */
export function unwrapCommand(command: unknown): string {
  const text = typeof command === 'string' ? command : '';
  const wrapped = /^\S*\/?(?:ba|z)?sh -l?c '(.*)'$/s.exec(text);
  return wrapped ? wrapped[1].replaceAll(`'\\''`, `'`) : text;
}

const changesIn = (item: Json): Json[] => (Array.isArray(item.changes) ? item.changes.filter(isObject) : []);

/** A tool call as the panel knows them, from one of Codex's items; null for what isn't one. */
function toolOf(item: Json, id: string): RunEvent | null {
  if (item.type === 'commandExecution') {
    return { type: 'tool', id, name: 'Bash', input: { command: unwrapCommand(item.command) } };
  }
  if (item.type === 'fileChange') {
    return { type: 'tool', id, name: 'Edit', input: { file_path: changesIn(item)[0]?.path } };
  }
  if (item.type === 'mcpToolCall' && typeof item.tool === 'string') {
    const input = isObject(item.arguments) ? item.arguments : {};
    return { type: 'tool', id, name: `mcp__${String(item.server)}__${item.tool}`, input };
  }
  return null;
}

const DIDNT_WORK = new Set(['failed', 'declined']);

const TOOL_ITEMS = new Set(['commandExecution', 'fileChange', 'mcpToolCall']);

/** What one of Codex's notifications means for the panel. */
export function readCodexNotification(method: string, params: Json): RunEvent[] {
  if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
    return [{ type: 'text', text: params.delta }];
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

/** What a file change would do, for the person deciding. */
export function fileChangeInput(item: Json | undefined): { tool: string; input: Json } {
  const changes = item ? changesIn(item) : [];
  const [only] = changes;
  if (changes.length === 1 && typeof only.path === 'string') {
    return { tool: 'Edit', input: { file_path: only.path, content: String(only.diff ?? '') } };
  }
  const listed = changes.map((c) => `${String(c.path)}\n\n${String(c.diff ?? '')}`).join('\n\n');
  return { tool: 'Edit', input: { command: listed || 'Changes to files it did not name.' } };
}

/** Why a finished turn didn't work, or null if it did. */
export function turnFailure(params: Json): string | null {
  const turn = isObject(params.turn) ? params.turn : {};
  if (turn.status === 'completed') return null;
  if (turn.status === 'interrupted') return 'It was interrupted.';
  const error = isObject(turn.error) ? turn.error.message : null;
  return typeof error === 'string' && error ? error : 'Codex stopped with an error.';
}
