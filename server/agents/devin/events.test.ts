import { describe, expect, it } from 'vitest';
import { chosenOption, devinTool, isCanvasTool, readDevinUpdate, updatedCall } from './events.ts';

describe('devinTool', () => {
  it('reads a kind of call as the tool the panel can describe', () => {
    expect(devinTool({ kind: 'execute', title: 'x', rawInput: { command: 'ls' } })).toEqual({
      name: 'Bash',
      input: { command: 'ls' },
    });
    expect(devinTool({ kind: 'read', locations: [{ path: 'a.ts' }] })).toEqual({
      name: 'Read',
      input: { file_path: 'a.ts' },
    });
    expect(devinTool({ kind: 'edit', content: [{ type: 'diff', path: 'a.ts', oldText: '1', newText: '2' }] })).toEqual({
      name: 'Edit',
      input: { file_path: 'a.ts', old_string: '1', new_string: '2' },
    });
  });

  it('shows what a command is even if it did not say', () => {
    expect(devinTool({ kind: 'execute', title: 'npm test' }).input.command).toBe('npm test');
  });
});

describe('isCanvasTool', () => {
  it('knows one by its tool name and an input that tool takes', () => {
    expect(isCanvasTool({ name: 'mcp__canvas__set_status' })).toBe(true);
    const call = { toolCallId: 't', title: 'Say what it does', name: 'mcp__canvas__set_status', kind: 'other' };
    expect(isCanvasTool({ ...call, status: 'pending', rawInput: { text: 'Looking', page: '/' } })).toBe(true);
    // Lists with nothing in them say no more than none.
    expect(isCanvasTool({ ...call, content: [], locations: [] })).toBe(true);
    expect(isCanvasTool({ ...call, content: [], locations: [{ path: 'a' }] })).toBe(false);
    expect(isCanvasTool({ ...call, content: [null], locations: [] })).toBe(false);
  });

  it('is not one by its title, by a name no tool of the canvas has, or with anything that tool does not take', () => {
    const name = 'mcp__canvas__set_status';
    expect(isCanvasTool({ title: name, rawInput: { text: 'x' } })).toBe(false);
    expect(isCanvasTool({ name: 'mcp__canvas__x' })).toBe(false);
    expect(isCanvasTool({ name: 'mcp__canvas__constructor' })).toBe(false);
    for (const rawInput of [{ command: 'mv a b' }, { file_path: 'a.ts' }, { text: 'x', to: 'b' }, 'mv a b'])
      expect(isCanvasTool({ name, rawInput })).toBe(false);
    expect(isCanvasTool({ name, kind: 'copy' })).toBe(false);
    expect(isCanvasTool({ name, newPath: 'b' })).toBe(false);
    expect(isCanvasTool({ name, content: { type: 'diff' } })).toBe(false);
  });

  it('is not taken in by a title that only looks like one', () => {
    expect(isCanvasTool({ title: 'mcp__canvas__x rm -rf /' })).toBe(false);
    expect(isCanvasTool({ title: 'mcp__canvas__x', kind: 'execute' })).toBe(false);
    expect(isCanvasTool({ title: 'mcp__other__x' })).toBe(false);
  });
});

describe('readDevinUpdate', () => {
  it('reads text and tool calls', () => {
    expect(readDevinUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hi' } })).toEqual([
      { type: 'text', text: 'hi' },
    ]);
    expect(
      readDevinUpdate({ sessionUpdate: 'tool_call', toolCallId: 't', kind: 'execute', rawInput: { command: 'ls' } }),
    ).toEqual([{ type: 'tool', id: 't', name: 'Bash', input: { command: 'ls' } }]);
  });

  it('says when a call is over, and not before', () => {
    const at = (status: string) => readDevinUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 't', status });
    expect(at('in_progress')).toEqual([]);
    expect(at('completed')).toEqual([{ type: 'tool-result', id: 't', failed: false }]);
    expect(at('failed')).toEqual([{ type: 'tool-result', id: 't', failed: true }]);
  });
});

describe('updatedCall', () => {
  const diff = (file: string) => ({ type: 'diff', path: file, oldText: '1', newText: '2' });
  const draft = { toolCallId: 't', kind: 'edit', content: [diff('.canvas/drafts/a.html')] };

  it('is the call with what the update says, which may be more than it began with', () => {
    const call = updatedCall(draft, { toolCallId: 't', content: [diff('.canvas/drafts/a.html'), diff('b.ts')] });
    expect(devinTool(call).input.changes).toHaveLength(2);
    expect(devinTool(updatedCall(draft, { kind: 'delete' })).input).toMatchObject({ changes: [{ kind: 'delete' }] });
  });

  it('changes nothing by null, and keeps the edits shown when what comes shows none', () => {
    expect(updatedCall(draft, { kind: null, content: null })).toEqual(draft);
    const printed = { type: 'content', content: { type: 'text', text: 'ok' } };
    expect(updatedCall(draft, { content: [printed] }).content).toEqual([...draft.content, printed]);
  });

  it('is what the panel is told of, when an update says more of what it does', () => {
    const update = { sessionUpdate: 'tool_call_update', toolCallId: 't', kind: 'move', locations: [{ path: 'b.ts' }] };
    const [event] = readDevinUpdate(update, updatedCall({ toolCallId: 't', locations: [] }, update));
    expect(event).toMatchObject({ type: 'tool', id: 't', name: 'Edit', input: { changes: [{ kind: 'move' }] } });
  });
});

describe('chosenOption', () => {
  const options = [
    { optionId: 'a', kind: 'allow_always' },
    { optionId: 'o', kind: 'allow_once' },
    { optionId: 'r', kind: 'reject_once' },
  ];

  it('says yes or no just this once, never for good', () => {
    expect(chosenOption(options, true)).toBe('o');
    expect(chosenOption(options, false)).toBe('r');
  });

  it("finds nothing if the once isn't on offer, which cancels", () => {
    expect(chosenOption([{ optionId: 'a', kind: 'allow_always' }], true)).toBeNull();
    expect(chosenOption(undefined, true)).toBeNull();
  });
});
