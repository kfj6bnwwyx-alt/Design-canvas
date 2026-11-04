import { describe, expect, it } from 'vitest';
import { describeTool, readLine } from './stream.ts';

const line = (v: unknown) => JSON.stringify(v);

describe('readLine', () => {
  it('finds the session', () => {
    expect(readLine(line({ type: 'system', subtype: 'init', session_id: 's1' }))).toEqual([
      { type: 'session', id: 's1' },
    ]);
  });

  it('takes text from the deltas', () => {
    const raw = line({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'Hi' } } });
    expect(readLine(raw)).toEqual([{ type: 'text', text: 'Hi' }]);
  });

  it('takes tools from whole messages, and not their text, which the deltas already gave', () => {
    const raw = line({
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: 'Hi' },
          { type: 'tool_use', name: 'Read', input: { file_path: 'a.ts' } },
        ],
      },
    });
    expect(readLine(raw)).toEqual([{ type: 'tool', name: 'Read', input: { file_path: 'a.ts' } }]);
  });

  it('reports how a run ended', () => {
    expect(readLine(line({ type: 'result', is_error: false }))).toEqual([{ type: 'result', error: null }]);
    expect(readLine(line({ type: 'result', is_error: true, result: 'Out of credit' }))).toEqual([
      { type: 'result', error: 'Out of credit' },
    ]);
  });

  it('skips anything else, and anything that is not JSON', () => {
    expect(readLine('not json')).toEqual([]);
    expect(readLine(line({ type: 'rate_limit_event' }))).toEqual([]);
    expect(readLine('null')).toEqual([]);
  });
});

describe('describeTool', () => {
  it('says what a tool did in a few words', () => {
    expect(describeTool('Edit', { file_path: '/a/b/c.ts' })).toBe('Changed b/c.ts');
    expect(describeTool('Bash', { command: 'npm test' })).toBe('Ran npm test');
    expect(describeTool('mcp__canvas__draft_screen', { name: 'Compact' })).toBe('Drew Compact');
  });

  it('leaves out tools that only report back', () => {
    expect(describeTool('mcp__canvas__set_status', {})).toBeNull();
  });
});
