import { isObject } from '../../src/shared/guards.ts';
import { isModelName } from '../../src/shared/runChoice.ts';
import type { RunTokens } from '../../src/shared/runCost.ts';
import { changesDone, shortName } from './changeShown.ts';
import { changesOf } from './fileChanges.ts';
import { tokensOf } from './runCost.ts';

/** What matters to the panel in one line of Claude Code's stream-json output. */
export type StreamEvent =
  | { type: 'session'; id: string; model?: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; id: string; name: string; input: Record<string, unknown> }
  /** `exited`: a command that failed by itself, so some of it may have been done. */
  | { type: 'tool-result'; id: string; failed: boolean; exited?: true }
  | { type: 'result'; error: string | null; tokens?: RunTokens };

type Json = Record<string, unknown>;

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

/** What Claude Code begins a command's result with when it ran and failed; a refusal has words of its own. */
const EXITED = /^(?:Error: )?Exit code \d+/;

const wordsIn = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : blocksIn({ content })
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join('');

/** How each tool call came out: a refused one comes back as an error, so a call isn't yet something that happened. */
const resultsIn = (message: unknown): StreamEvent[] =>
  blocksIn(message)
    .filter((b) => b.type === 'tool_result' && typeof b.tool_use_id === 'string')
    .map((b) => {
      const failed = b.is_error === true;
      const exited = failed && EXITED.test(wordsIn(b.content));
      return { type: 'tool-result', id: b.tool_use_id as string, failed, ...(exited && { exited }) };
    });

function resultOf(line: Json): StreamEvent {
  const tokens = tokensOf(line.usage);
  const took = tokens && { tokens };
  if (!line.is_error) return { type: 'result', error: null, ...took };
  const said = typeof line.result === 'string' && line.result ? line.result : 'Claude stopped with an error.';
  return { type: 'result', error: said, ...took };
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
    return [{ type: 'session', id: line.session_id, ...(isModelName(line.model) && { model: line.model }) }];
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

const said = (input: Json, key: string, otherwise: string) => String(input[key] ?? otherwise);

type Describe = (input: Json) => string | null;

const nothing: Describe = () => null;
const changed: Describe = (input) => changesDone(changesOf('Edit', { file_path: input.path, ...input }));
const searched: Describe = (input) => `Searched for ${said(input, 'pattern', 'files')}`;

/** Canvas tools that only report back aren't worth a line. */
const CANVAS_TOOLS: Record<string, Describe> = {
  set_status: nothing,
  approve_tool: nothing,
  draft_screen: (input) => `Drew ${said(input, 'name', 'a draft')}`,
  propose_variant: (input) => `Proposed ${said(input, 'name', 'a variant')}`,
  screenshot_page: (input) => `Looked at ${said(input, 'page', 'the page')}`,
};

const TOOLS: Record<string, Describe> = {
  Bash: (input) => `Ran ${said(input, 'command', '').slice(0, 80)}`,
  Read: (input) => `Read ${shortName(input.file_path ?? input.path) || 'a file'}`,
  Edit: changed,
  MultiEdit: changed,
  Write: changed,
  ToolSearch: nothing,
  // The answer has a line of its own (`ClaudeRuns.answerQuestion`).
  AskUserQuestion: nothing,
  Grep: searched,
  Glob: searched,
  SandboxNetworkAccess: (input) => `Connected to ${said(input, 'host', 'the network')}`,
};

const own = (table: Record<string, Describe>, name: string) => (Object.hasOwn(table, name) ? table[name] : undefined);

/** A tool call as a few words for the panel. */
export function describeTool(name: string, input: Json): string | null {
  if (!name.startsWith('mcp__canvas__')) return (own(TOOLS, name) ?? (() => name))(input);
  const canvas = name.slice('mcp__canvas__'.length);
  return (own(CANVAS_TOOLS, canvas) ?? (() => canvas.replaceAll('_', ' ')))(input);
}

const UNDONE: [string, string][] = [
  ['Changed ', "Didn't change "],
  ['Created ', "Didn't create "],
  ['Deleted ', "Didn't delete "],
  ['Moved ', "Didn't move "],
  ['Ran ', "Didn't run "],
  ['Read ', "Couldn't read "],
  ['Drew ', "Didn't draw "],
  ['Proposed ', "Didn't propose "],
  ['Looked at ', "Couldn't look at "],
  ['Searched for ', "Couldn't search for "],
  ['Connected to ', "Didn't connect to "],
];

/** The line for a tool call that was refused or failed, which says the opposite of what it would have. */
export function didntHappen(line: string): string {
  const undone = UNDONE.find(([did]) => line.startsWith(did));
  return undone ? undone[1] + line.slice(undone[0].length) : `Didn't work: ${line}`;
}

/** The line for a tool call that came to nothing. A command that ran and failed did run, and may have done part of it. */
export const failedLine = (line: string, exited = false): string =>
  exited && line.startsWith('Ran ') ? `Failed: ${line.slice('Ran '.length)}` : didntHappen(line);
