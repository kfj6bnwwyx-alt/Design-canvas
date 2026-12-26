import { describe, expect, it } from 'vitest';
import { describeTool, didntHappen, readLine } from './stream.ts';

const line = (v: unknown) => JSON.stringify(v);

describe('readLine', () => {
  it('finds the session', () => {
    expect(readLine(line({ type: 'system', subtype: 'init', session_id: 's1' }))).toEqual([
      { type: 'session', id: 's1' },
    ]);
  });

  it('takes the model a session runs with, and none that isn’t a name', () => {
    const init = (model: unknown) => readLine(line({ type: 'system', subtype: 'init', session_id: 's1', model }));
    expect(init('claude-opus-5-5')).toEqual([{ type: 'session', id: 's1', model: 'claude-opus-5-5' }]);
    for (const model of [7, 'two words', '']) expect(init(model)).toEqual([{ type: 'session', id: 's1' }]);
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
          { type: 'tool_use', id: 'c1', name: 'Read', input: { file_path: 'a.ts' } },
        ],
      },
    });
    expect(readLine(raw)).toEqual([{ type: 'tool', id: 'c1', name: 'Read', input: { file_path: 'a.ts' } }]);
  });

  it('takes how each tool call came out', () => {
    const raw = line({
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: 'c1', content: 'ok' },
          { type: 'tool_result', tool_use_id: 'c2', is_error: true, content: 'refused' },
          { type: 'text', text: 'not a result' },
        ],
      },
    });
    expect(readLine(raw)).toEqual([
      { type: 'tool-result', id: 'c1', failed: false },
      { type: 'tool-result', id: 'c2', failed: true },
    ]);
  });

  it('reports how a run ended', () => {
    expect(readLine(line({ type: 'result', is_error: false }))).toEqual([{ type: 'result', error: null }]);
    expect(readLine(line({ type: 'result', is_error: true, result: 'Out of credit' }))).toEqual([
      { type: 'result', error: 'Out of credit' },
    ]);
  });

  it('takes the tokens a result gives, whether it worked or not', () => {
    const usage = {
      input_tokens: 120,
      cache_creation_input_tokens: 2000,
      cache_read_input_tokens: 38_000,
      output_tokens: 1900,
    };
    const tokens = { in: 40_120, cached: 38_000, out: 1900 };
    expect(readLine(line({ type: 'result', is_error: false, usage }))).toEqual([
      { type: 'result', error: null, tokens },
    ]);
    expect(readLine(line({ type: 'result', is_error: true, result: 'No', usage }))).toEqual([
      { type: 'result', error: 'No', tokens },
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

describe('didntHappen', () => {
  it('says what was refused rather than what was tried', () => {
    expect(didntHappen('Changed src/app.css')).toBe("Didn't change src/app.css");
    expect(didntHappen('Ran npm test')).toBe("Didn't run npm test");
    expect(didntHappen('WebFetch')).toBe("Didn't work: WebFetch");
  });
});
