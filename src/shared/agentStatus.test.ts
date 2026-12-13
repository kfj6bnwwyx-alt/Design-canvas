import { describe, expect, it } from 'vitest';
import { MAX_STATUS, parseAgentStatus } from './agentStatus.ts';

describe('parseAgentStatus', () => {
  it('clears on anything that is not an object with text', () => {
    for (const bad of [null, undefined, 'x', 5, {}, { text: 5 }, { text: '   ' }]) {
      expect(parseAgentStatus(bad)).toBeNull();
    }
  });

  it('trims and clips the text', () => {
    expect(parseAgentStatus({ text: '  hi  ' })).toEqual({ text: 'hi' });
    expect(parseAgentStatus({ text: 'x'.repeat(MAX_STATUS + 50) })?.text).toHaveLength(MAX_STATUS);
  });

  it('keeps only same-origin pages', () => {
    expect(parseAgentStatus({ text: 'a', page: '/p' })).toEqual({ text: 'a', page: '/p' });
    expect(parseAgentStatus({ text: 'a', page: '//evil.example' })).toEqual({ text: 'a' });
    expect(parseAgentStatus({ text: 'a', page: 'https://x.example/' })).toEqual({ text: 'a' });
  });

  it('keeps a selector only with a page, non-blank and within the limit', () => {
    expect(parseAgentStatus({ text: 'a', selector: 'h1' })).toEqual({ text: 'a' });
    expect(parseAgentStatus({ text: 'a', page: '/p', selector: 'h1' })).toEqual({
      text: 'a',
      page: '/p',
      selector: 'h1',
    });
    expect(parseAgentStatus({ text: 'a', page: '/p', selector: '  ' })).toEqual({ text: 'a', page: '/p' });
    expect(parseAgentStatus({ text: 'a', page: '/p', selector: 'x'.repeat(2001) })).toEqual({
      text: 'a',
      page: '/p',
    });
  });
});
