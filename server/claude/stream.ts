/** What matters to the panel in one line of Claude Code's stream-json output. */
export type StreamEvent =
  | { type: 'session'; id: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool-result'; id: string; failed: boolean }
  | { type: 'result'; error: string | null };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null;

const blocksIn = (message: unknown): Json[] => {
  const content = isObject(message) ? message.content : null;
  return Array.isArray(content) ? content.filter(isObject) : [];
};

const toolsIn = (message: unknown): StreamEvent[] =>
  blocksIn(message)
    .filter((b) => b.type === 'tool_use' && typeof b.name === 'string' && typeof b.id === 'string')
    .map((b) => ({
      type: 'tool',
      id: b.id as string,
      name: b.name as string,
      input: isObject(b.input) ? b.input : {},
    }));

/** How each tool call came out: a refused one comes back as an error, so a call isn't yet something that happened. */
const resultsIn = (message: unknown): StreamEvent[] =>
  blocksIn(message)
    .filter((b) => b.type === 'tool_result' && typeof b.tool_use_id === 'string')
    .map((b) => ({ type: 'tool-result', id: b.tool_use_id as string, failed: b.is_error === true }));

function resultOf(line: Json): StreamEvent {
  if (!line.is_error) return { type: 'result', error: null };
  const said = typeof line.result === 'string' && line.result ? line.result : 'Claude stopped with an error.';
  return { type: 'result', error: said };
}

/** The events in one line, none if it's something else or not JSON. Text comes from the deltas, tools whole. */
export function readLine(raw: string): StreamEvent[] {
  let line: unknown;
  try {
    line = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!isObject(line)) return [];
  if (line.type === 'system' && line.subtype === 'init' && typeof line.session_id === 'string') {
    return [{ type: 'session', id: line.session_id }];
  }
  if (line.type === 'stream_event' && isObject(line.event) && isObject(line.event.delta)) {
    const { type, text } = line.event.delta;
    return type === 'text_delta' && typeof text === 'string' ? [{ type: 'text', text }] : [];
  }
  if (line.type === 'assistant') return toolsIn(line.message);
  if (line.type === 'user') return resultsIn(line.message);
  if (line.type === 'result') return [resultOf(line)];
  return [];
}

const fileName = (v: unknown) => (typeof v === 'string' ? v.split('/').slice(-2).join('/') : '');

/** A tool call as a few words for the panel. Canvas tools that only report back aren't worth a line. */
export function describeTool(name: string, input: Json): string | null {
  const canvas = name.startsWith('mcp__canvas__') ? name.slice('mcp__canvas__'.length) : null;
  if (canvas === 'set_status' || canvas === 'approve_tool') return null;
  if (canvas === 'draft_screen') return `Drew ${String(input.name ?? 'a draft')}`;
  if (canvas === 'propose_variant') return `Proposed ${String(input.name ?? 'a variant')}`;
  if (canvas === 'screenshot_page') return `Looked at ${String(input.page ?? 'the page')}`;
  if (canvas) return canvas.replaceAll('_', ' ');
  if (name === 'Bash') return `Ran ${String(input.command ?? '').slice(0, 80)}`;
  const file = fileName(input.file_path ?? input.path);
  if (name === 'Read') return file ? `Read ${file}` : 'Read a file';
  if (name === 'Edit' || name === 'MultiEdit' || name === 'Write') return file ? `Changed ${file}` : 'Changed a file';
  if (name === 'ToolSearch') return null;
  if (name === 'Grep' || name === 'Glob') return `Searched for ${String(input.pattern ?? 'files')}`;
  return name;
}

const UNDONE: [string, string][] = [
  ['Changed ', "Didn't change "],
  ['Ran ', "Didn't run "],
  ['Read ', "Couldn't read "],
  ['Drew ', "Didn't draw "],
  ['Proposed ', "Didn't propose "],
  ['Looked at ', "Couldn't look at "],
  ['Searched for ', "Couldn't search for "],
];

/** The line for a tool call that was refused or failed, which says the opposite of what it would have. */
export function didntHappen(line: string): string {
  const undone = UNDONE.find(([did]) => line.startsWith(did));
  return undone ? undone[1] + line.slice(undone[0].length) : `Didn't work: ${line}`;
}
