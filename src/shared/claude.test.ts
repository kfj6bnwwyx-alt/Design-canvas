import { describe, expect, it } from 'vitest';
import { parseAskRequest, parseClaudeState } from './claude.ts';

describe('parseClaudeState', () => {
  it('has nothing to show for what is not a state', () => {
    for (const bad of [null, 'x', 3]) {
      expect(parseClaudeState(bad)).toEqual({
        unavailable: null,
        turns: [],
        approvals: [],
        notice: null,
        agent: 'claude',
        agents: [{ id: 'claude', name: 'Claude' }],
      });
    }
  });

  it('keeps what is well formed and leaves out the rest', () => {
    const state = parseClaudeState({
      unavailable: 'No',
      notice: 'Hm',
      turns: [
        { id: 'a', prompt: 'p', status: 'done', parts: [{ kind: 'text', text: 'ok' }, { kind: 'odd', text: 'x' }, 1] },
        { id: 'b', prompt: 'p', status: 'nonsense', parts: [] },
        { prompt: 'no id', status: 'done', parts: [] },
      ],
      approvals: [{ id: 'a1', turn: 'r1', tool: 'Bash', detail: 'ls' }, { id: 'a2' }],
    });
    expect(state.unavailable).toBe('No');
    expect(state.notice).toBe('Hm');
    expect(state.turns).toEqual([{ id: 'a', prompt: 'p', status: 'done', parts: [{ kind: 'text', text: 'ok' }] }]);
    expect(state.approvals).toEqual([{ id: 'a1', turn: 'r1', tool: 'Bash', detail: 'ls' }]);
  });
});

describe('parseAskRequest height', () => {
  it('keeps a height within what a screen can be, and drops what is not one', () => {
    const at = (height: unknown) =>
      parseAskRequest({ prompt: 'x', target: { page: '/', device: 'Tablet', name: 'a', height } })?.target?.height;
    expect(at(640)).toBe(640);
    expect(at(1e9)).toBe(20_000);
    expect(at('640')).toBeUndefined();
    expect(at(undefined)).toBeUndefined();
  });
});
