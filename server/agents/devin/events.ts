import { isObject } from '../../../src/shared/guards.ts';
import type { RunEvent } from '../types.ts';

type Json = Record<string, unknown>;

/** A tool call as the panel knows them, whatever Devin calls it. */
export interface DevinTool {
  name: string;
  input: Json;
}

const firstPath = (call: Json): unknown => {
  const [first] = Array.isArray(call.locations) ? call.locations.filter(isObject) : [];
  return first?.path;
};

/** The edit in a tool call's content: what it would actually change. */
function diffIn(call: Json): Json | null {
  const diff = Array.isArray(call.content) ? call.content.filter(isObject).find((c) => c.type === 'diff') : undefined;
  if (!diff) return null;
  return { file_path: diff.path, old_string: String(diff.oldText ?? ''), new_string: String(diff.newText ?? '') };
}

const inputOf = (call: Json): Json => (isObject(call.rawInput) ? call.rawInput : {});

const nameOf = (call: Json): string =>
  [call.name, call.title].find((v): v is string => typeof v === 'string' && !!v) ?? 'a tool';

/** How ACP's kinds of tool call read as the tools the panel can describe. */
const BY_KIND: Record<string, (call: Json) => DevinTool> = {
  execute: (call) => ({ name: 'Bash', input: { ...inputOf(call), command: inputOf(call).command ?? nameOf(call) } }),
  edit: (call) => ({ name: 'Edit', input: diffIn(call) ?? { file_path: firstPath(call) } }),
  delete: (call) => ({ name: 'Edit', input: { file_path: firstPath(call) } }),
  move: (call) => ({ name: 'Edit', input: { file_path: firstPath(call) } }),
  read: (call) => ({ name: 'Read', input: { file_path: firstPath(call) } }),
  search: (call) => ({ name: 'Grep', input: { pattern: inputOf(call).pattern ?? nameOf(call) } }),
};

const ACTS = new Set(['execute', 'edit', 'delete', 'move']);

/** Whether a call is to one of the canvas's own tools: exactly that name, and not a kind that changes things elsewhere. */
export const isCanvasTool = (call: Json): boolean =>
  /^mcp__canvas__\w+$/.test(nameOf(call)) && !ACTS.has(String(call.kind));

export function devinTool(call: Json): DevinTool {
  const name = nameOf(call);
  if (isCanvasTool(call)) return { name, input: inputOf(call) };
  const byKind = typeof call.kind === 'string' ? BY_KIND[call.kind] : undefined;
  return byKind ? byKind(call) : { name, input: inputOf(call) };
}

const OVER = new Set(['completed', 'failed']);

const asCall = (update: Json, id: string): RunEvent => {
  const { name, input } = devinTool(update);
  return { type: 'tool', id, name, input };
};

const textOf = (update: Json) => (isObject(update.content) ? update.content.text : null);

/** What one of Devin's session updates means for the panel. */
export function readDevinUpdate(update: Json): RunEvent[] {
  if (update.sessionUpdate === 'agent_message_chunk') {
    const text = textOf(update);
    return typeof text === 'string' ? [{ type: 'text', text }] : [];
  }
  const id = update.toolCallId;
  if (typeof id !== 'string') return [];
  const over = OVER.has(String(update.status))
    ? [{ type: 'tool-result' as const, id, failed: update.status === 'failed' }]
    : [];
  if (update.sessionUpdate === 'tool_call') return [asCall(update, id), ...over];
  return update.sessionUpdate === 'tool_call_update' ? over : [];
}

/** Which of the options on offer says yes or no, just this once: anything remembered would skip the panel next time. */
export function chosenOption(options: unknown, allowed: boolean): string | null {
  const kind = allowed ? 'allow_once' : 'reject_once';
  const found = Array.isArray(options) ? options.filter(isObject).find((o) => o.kind === kind) : undefined;
  return typeof found?.optionId === 'string' ? found.optionId : null;
}
