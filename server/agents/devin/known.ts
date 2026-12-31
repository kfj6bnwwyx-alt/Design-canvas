// What the canvas knows a Devin tool call may hold: the Agent Client Protocol's own fields, and for each kind of call the
// input it takes for plain. Devin's real inputs have never been seen here, so these are the usual names of an editing
// tool's fields. Anything else is not guessed at: it's shown, and asked about.

import { isObject } from '../../../src/shared/guards.ts';
import { anything, isFlag, isNumber, isText, type Shape, type Unread, unreadIn } from '../knownShape.ts';
import { namesFiles } from '../patchText.ts';

type Json = Record<string, unknown>;

/** Text that is only text, and no patch of some other file. */
const plainText = (v: unknown) => typeof v === 'string' && !namesFiles(v);

/** What the usual text editing tool calls its own plain changes, in an input that says `command` for them. */
export const EDITOR_WORDS = new Set<unknown>(['create', 'str_replace', 'insert', 'undo_edit']);
export const PLAIN_WORDS = new Set<unknown>(['add', 'create', 'edit', 'modify', 'update']);

/** An input that says no more than its diff does. A path in it is held against the diff's by what reads the changes. */
export const EDIT_INPUT: Shape = {
  command: (v) => EDITOR_WORDS.has(v),
  path: isText,
  file_path: isText,
  old_str: plainText,
  new_str: plainText,
  old_string: plainText,
  new_string: plainText,
  file_text: plainText,
  content: plainText,
  insert_line: isNumber,
  view_range: [isNumber],
  replace_all: isFlag,
};

export const READ_INPUT: Shape = {
  path: isText,
  file_path: isText,
  offset: isNumber,
  limit: isNumber,
  view_range: [isNumber],
};

export const SEARCH_INPUT: Shape = { pattern: isText };

/** What may stand beside a command and changes nothing about it. */
export const COMMAND_INPUT: Shape = { description: isText, timeout: isNumber };

const NOTHING: Shape = {};

const DIFF: Shape = {
  type: isText,
  path: isText,
  oldText: plainText,
  newText: plainText,
  _meta: { kind: (v) => v === 'delete' || PLAIN_WORDS.has(v) },
};

const WORDS: Shape = {
  type: isText,
  content: { type: (v) => v === 'text', text: plainText, annotations: NOTHING, _meta: NOTHING },
  _meta: NOTHING,
};

const CONTENT: Record<string, Shape> = { diff: DIFF, content: WORDS };

function unreadContent(content: unknown): Unread[] {
  if (content === null || content === undefined) return [];
  if (!Array.isArray(content)) return [{ at: 'content', value: content }];
  return content.flatMap((item, i) => {
    const type = isObject(item) ? String(item.type) : '';
    return unreadIn(item, Object.hasOwn(CONTENT, type) ? CONTENT[type] : NOTHING, `content[${i}]`);
  });
}

/** Every part of a call that isn't the protocol's, or isn't what `input` says its raw input may have. */
export function unreadCall({ content, ...call }: Json, input: Shape): Unread[] {
  const known: Shape = {
    sessionUpdate: isText,
    toolCallId: isText,
    title: isText,
    name: isText,
    kind: isText,
    status: isText,
    // What came of it, which is after any asking.
    rawOutput: anything,
    locations: [{ path: isText, line: isNumber, _meta: NOTHING }],
    rawInput: input,
    _meta: NOTHING,
  };
  return [...unreadIn(call, known), ...unreadContent(content)];
}
