import { isObject } from '../../../src/shared/guards.ts';
import { asInput } from '../../claude/fileChanges.ts';
import type { RunEvent } from '../types.ts';
import { ACTS, commandIn, devinChanges, diffsIn, filesNamed, inputOf, nameOf, objectsIn } from './changes.ts';

type Json = Record<string, unknown>;

/** A tool call as the panel knows them, whatever Devin calls it. */
interface DevinTool {
  name: string;
  input: Json;
}

const firstPath = (call: Json): unknown => objectsIn(call.locations)[0]?.path;

/** How ACP's kinds of tool call that change nothing read as the tools the panel can describe. */
const BY_KIND: Record<string, (call: Json) => DevinTool> = {
  read: (call) => ({ name: 'Read', input: { file_path: firstPath(call) } }),
  search: (call) => ({ name: 'Grep', input: { pattern: inputOf(call).pattern ?? nameOf(call) } }),
};

/** Claude's names for tools that change files or run commands, which mean nothing certain as the title of a call. */
const TAKEN = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash']);

/**
 * Whether a call is to one of the canvas's own tools: exactly that name, and nothing about it that changes things
 * elsewhere, which none of them says it does.
 */
export const isCanvasTool = (call: Json): boolean =>
  /^mcp__canvas__\w+$/.test(nameOf(call)) &&
  !ACTS.has(String(call.kind)) &&
  !diffsIn(call).length &&
  !objectsIn(call.locations).length;

const FILE_KINDS = new Set(['edit', 'delete', 'move']);

/** Whether a call is one that changes files: by its kind, by an edit it shows, or by a name that would pass for one. */
const changesFiles = (call: Json) =>
  FILE_KINDS.has(String(call.kind)) || diffsIn(call).length > 0 || TAKEN.has(nameOf(call));

/** A command, whatever kind it was called, with the files it says it changes. */
function asCommand(call: Json, command: unknown, root: string): DevinTool {
  const { changes: _theirs, ...input } = inputOf(call);
  const listed = FILE_KINDS.has(String(call.kind)) || diffsIn(call).length > 0;
  return { name: 'Bash', input: { ...input, command, ...(listed && { changes: devinChanges(call, root) }) } };
}

/** A tool the canvas knows nothing of: as it came, with every file it names. */
function asItCame(call: Json): DevinTool {
  const files = filesNamed(call);
  return { name: nameOf(call), input: files.length ? { files, input: inputOf(call) } : inputOf(call) };
}

export function devinTool(call: Json, root = '/'): DevinTool {
  if (isCanvasTool(call)) return { name: nameOf(call), input: inputOf(call) };
  const known = typeof call.kind === 'string' && Object.hasOwn(BY_KIND, call.kind) ? BY_KIND[call.kind] : null;
  const files = changesFiles(call);
  if (call.kind === 'execute') return asCommand(call, commandIn(call) ?? inputOf(call).command ?? nameOf(call), root);
  const command = files || known ? commandIn(call) : null;
  if (command) return asCommand(call, command, root);
  if (files) return { name: 'Edit', input: asInput(devinChanges(call, root)) };
  return known ? known(call) : asItCame(call);
}

/**
 * A call as it is now, once an update to it has come: an update names only what changed, and null changes nothing. New
 * content that shows no edit leaves the edits it showed before, since it's most often what the tool printed.
 */
export function updatedCall(before: Json | undefined, update: Json): Json {
  const said = Object.fromEntries(Object.entries(update).filter(([, v]) => v !== null && v !== undefined));
  const call = { ...before, ...said };
  const kept = before && !diffsIn(call).length ? diffsIn(before) : [];
  return kept.length ? { ...call, content: [...kept, ...objectsIn(call.content)] } : call;
}

const OVER = new Set(['completed', 'failed']);

const asCall = (call: Json, id: string): RunEvent => {
  const { name, input } = devinTool(call);
  return { type: 'tool', id, name, input };
};

const textOf = (update: Json) => (isObject(update.content) ? update.content.text : null);

/** What an update can change about what a call does. */
const TELLING = ['name', 'title', 'kind', 'locations', 'rawInput'];
const tellsMore = (update: Json) => diffsIn(update).length > 0 || TELLING.some((key) => (update[key] ?? null) !== null);

/** What one of Devin's session updates means for the panel. `call` is the whole call it's about, as it is now. */
export function readDevinUpdate(update: Json, call: Json = update): RunEvent[] {
  if (update.sessionUpdate === 'agent_message_chunk') {
    const text = textOf(update);
    return typeof text === 'string' ? [{ type: 'text', text }] : [];
  }
  const id = update.toolCallId;
  if (typeof id !== 'string') return [];
  const over = OVER.has(String(update.status))
    ? [{ type: 'tool-result' as const, id, failed: update.status === 'failed' }]
    : [];
  if (update.sessionUpdate === 'tool_call') return [asCall(call, id), ...over];
  if (update.sessionUpdate !== 'tool_call_update') return [];
  return tellsMore(update) ? [asCall(call, id), ...over] : over;
}

/** Which of the options on offer says yes or no, just this once: anything remembered would skip the panel next time. */
export function chosenOption(options: unknown, allowed: boolean): string | null {
  const kind = allowed ? 'allow_once' : 'reject_once';
  const found = Array.isArray(options) ? options.filter(isObject).find((o) => o.kind === kind) : undefined;
  return typeof found?.optionId === 'string' ? found.optionId : null;
}
