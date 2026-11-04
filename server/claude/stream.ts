/** What matters to the panel in one line of Claude Code's stream-json output. */
export type StreamEvent =
  | { type: 'session'; id: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; input: Record<string, unknown> }
  | { type: 'result'; error: string | null };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null;

function toolsIn(message: unknown): StreamEvent[] {
  const content = isObject(message) ? message.content : null;
  if (!Array.isArray(content)) return [];
  return content
    .filter((b): b is Json => isObject(b) && b.type === 'tool_use' && typeof b.name === 'string')
    .map((b) => ({ type: 'tool', name: b.name as string, input: isObject(b.input) ? b.input : {} }));
}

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
