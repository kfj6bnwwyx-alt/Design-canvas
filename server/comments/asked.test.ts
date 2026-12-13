import { describe, expect, it } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import { formatAsked, parseAskedFile, waitingAsks } from './asked.ts';

const person = { kind: 'person' as const, name: 'Ana' };
const thread = (id: string, over: Partial<Thread> = {}): Thread => ({
  id,
  anchor: { kind: 'canvas', x: 0, y: 0 },
  resolved: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  messages: [{ id: `m_${id}`, author: person, body: 'Hi', createdAt: '2026-10-01T10:00:00.000Z' }],
  ...over,
});
const ask = { at: '2026-10-01T10:00:01.000Z', by: 'Ana' };
const claudeReply = {
  id: 'm_c2',
  author: { kind: 'claude' as const, name: 'Claude' },
  body: 'Done',
  createdAt: '2026-10-01T10:05:00.000Z',
};

describe('waitingAsks', () => {
  it('keeps only threads still waiting for Claude', () => {
    const waiting = thread('t_a', { askedClaude: ask });
    const resolved = thread('t_b', { askedClaude: ask, resolved: true });
    const answered = thread('t_c', { askedClaude: ask, messages: [claudeReply] });
    const plain = thread('t_d');
    expect([...waitingAsks([waiting, resolved, answered, plain]).keys()]).toEqual(['t_a']);
  });
});

describe('the asked file', () => {
  it('reads back what it wrote, and writes nothing when nobody waits', () => {
    const map = waitingAsks([thread('t_a', { askedClaude: ask })]);
    expect(parseAskedFile(formatAsked(map) as string)).toEqual(map);
    expect(formatAsked(new Map())).toBeNull();
  });

  it('skips what is not well formed and gives none for text that is not ours', () => {
    const text = JSON.stringify({
      version: 1,
      asked: { t_ok: ask, 'not an id!': ask, t_bad: { at: 5, by: 'x' }, t_long: { at: ask.at, by: 'x'.repeat(500) } },
    });
    expect([...parseAskedFile(text).keys()]).toEqual(['t_ok']);
    expect(parseAskedFile('nope').size).toBe(0);
    expect(parseAskedFile('[]').size).toBe(0);
    expect(parseAskedFile(JSON.stringify({ version: 2, asked: { t_ok: ask } })).size).toBe(0);
  });
});
