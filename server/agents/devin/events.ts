import { isObject } from '../../../src/shared/guards.ts';
import { asInput } from '../../claude/fileChanges.ts';
import { anything, type Shape, unreadShown } from '../knownShape.ts';
import type { RunEvent } from '../types.ts';
import { CANVAS_TOOL_FIELDS } from './canvasTools.ts';
import { asUnread, commandIn, devinChanges, diffsIn, filesNamed, inputOf, nameOf } from './changes.ts';
import { COMMAND_INPUT, READ_INPUT, SEARCH_INPUT, unreadCall } from './known.ts';

type Json = Record<string, unknown>;

/** A tool call as the panel knows them, whatever Devin calls it. */
interface DevinTool {
  name: string;
  input: Json;
}

/** A call that reads one file and says nothing else. */
function asRead(call: Json, root: string): DevinTool | null {
  const files = filesNamed(call, root);
  const isPlain = files.length === 1 && !unreadCall(call, READ_INPUT).length;
  return isPlain ? { name: 'Read', input: { file_path: files[0] } } : null;
}

function asSearch(call: Json, root: string): DevinTool | null {
  const isPlain = !filesNamed(call, root).length && !unreadCall(call, SEARCH_INPUT).length;
  return isPlain ? { name: 'Grep', input: { pattern: inputOf(call).pattern ?? nameOf(call) } } : null;
}

/** The kinds of call that change nothing, as the tools the panel can describe; null for one that says more than that. */
const BY_KIND: Record<string, (call: Json, root: string) => DevinTool | null> = { read: asRead, search: asSearch };

/** Claude's names for tools that change files or run commands, which mean nothing certain as the title of a call. */
const TAKEN = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash']);

const CANVAS_NAME = /^mcp__canvas__(\w+)$/;

/** Whether a list isn't there, or has nothing in it. */
const isNone = (v: unknown) => (v ?? null) === null || (Array.isArray(v) && !v.length);

/**
 * Whether a call is to one of the canvas's own tools. The protocol's `name` is the tool's; a title is words the model may
 * have written, so it never counts. Beyond the name, all of the call must be what that tool takes and nothing else.
 */
export const isCanvasTool = (call: Json): boolean => canvasToolIn(call) !== null;

/** The name of the canvas's own tool a call is to, or null (`isCanvasTool`). */
export function canvasToolIn(call: Json): string | null {
  const tool = CANVAS_NAME.exec(typeof call.name === 'string' ? call.name : '')?.[1] ?? '';
  if (!Object.hasOwn(CANVAS_TOOL_FIELDS, tool) || !['other', undefined, null].includes(call.kind as string))
    return null;
  const takes: Shape = Object.fromEntries(CANVAS_TOOL_FIELDS[tool].map((field) => [field, anything]));
  const { locations: places, content, ...rest } = call;
  return isNone(places) && isNone(content) && !unreadCall(rest, takes).length ? tool : null;
}

const FILE_KINDS = new Set(['edit', 'delete', 'move']);

/** Whether a call is one that changes files: by its kind, by an edit it shows, or by a name that would pass for one. */
const changesFiles = (call: Json) =>
  FILE_KINDS.has(String(call.kind)) || diffsIn(call).length > 0 || TAKEN.has(nameOf(call));

const UNSAID = { at: 'command', value: 'It did not say the command. What is above is only the title it gave.' };

/**
 * A command, whatever kind it was called, with the files it says it changes and whatever else it holds. One that can't be
 * found is its title, which a person must be told is no more than that.
 */
function asCommand(call: Json, found: ReturnType<typeof commandIn>, root: string): DevinTool {
  const rest = found ? { ...call, rawInput: found.rest } : call;
  const listed = FILE_KINDS.has(String(call.kind)) || diffsIn(call).length > 0;
  const { locations, ...others } = rest as Json;
  const places = filesNamed({ locations }, root).map((file) => ({ at: 'locations', value: file }));
  const unread = [...(found ? [] : [UNSAID]), ...unreadCall(others, COMMAND_INPUT), ...places];
  const changes = listed ? devinChanges(rest, root) : asUnread(unread);
  const { description } = inputOf(rest as Json);
  const said = typeof description === 'string' ? { description } : {};
  return {
    name: 'Bash',
    input: { command: found?.command ?? nameOf(call), ...said, ...(changes.length && { changes }) },
  };
}

/** A tool the canvas knows nothing of, or one that says more than its kind does: as it came, with every file it names. */
function asItCame(call: Json, root: string): DevinTool {
  const files = filesNamed(call, root);
  const unread = unreadCall(call, anything);
  const input = {
    ...(files.length && { files }),
    ...((call.rawInput ?? null) !== null && { input: call.rawInput }),
    ...(unread.length && { more: unreadShown(unread) }),
  };
  return { name: nameOf(call), input };
}

export function devinTool(call: Json, root = '/'): DevinTool {
  if (isCanvasTool(call)) return { name: nameOf(call), input: inputOf(call) };
  const known = typeof call.kind === 'string' && Object.hasOwn(BY_KIND, call.kind) ? BY_KIND[call.kind] : null;
  const files = changesFiles(call);
  const isCommand = call.kind === 'execute';
  const command = isCommand || ((files || known) && isObject(call.rawInput)) ? commandIn(call) : null;
  if (isCommand || command) return asCommand(call, command, root);
  if (files) return { name: 'Edit', input: asInput(devinChanges(call, root)) };
  return known?.(call, root) ?? asItCame(call, root);
}

/**
 * A call as it is now, once an update to it has come: an update names only what changed, and null changes nothing. New
 * content that shows no edit leaves the edits it showed before, since it's most often what the tool printed.
 */
export function updatedCall(before: Json | undefined, update: Json): Json {
  const said = Object.fromEntries(Object.entries(update).filter(([, v]) => v !== null && v !== undefined));
  const call = { ...before, ...said };
  const kept = before && !diffsIn(call).length ? diffsIn(before) : [];
  if (!kept.length) return call;
  const { content } = call as Json;
  return { ...call, content: [...kept, ...(Array.isArray(content) ? content : [content])] };
}

/** The call a request for leave names, with anything the request says that the protocol doesn't have, so it's shown. */
export function askedCall({ sessionId: _session, options: _options, toolCall, ...more }: Json): Json {
  const call = isObject(toolCall) ? toolCall : {};
  return Object.values(more).every((v) => v === null) ? call : { ...call, request: more };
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
