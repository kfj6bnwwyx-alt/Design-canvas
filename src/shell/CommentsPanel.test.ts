import { describe, expect, it } from 'vitest';
import type { Thread } from '../shared/comment.ts';
import { ago, claudeState, linkedSummary } from './CommentsPanel.tsx';

describe('ago', () => {
  const now = Date.parse('2026-10-29T12:00:00Z');
  it('reads as now, minutes, hours, then the date', () => {
    expect(ago('2026-10-29T11:59:30Z', now)).toBe('now');
    expect(ago('2026-10-29T11:55:00Z', now)).toBe('5m');
    expect(ago('2026-10-29T09:00:00Z', now)).toBe('3h');
    expect(ago('2026-10-20T09:00:00Z', now)).toMatch(/Oct|20/);
    expect(ago('not a date', now)).toBe('');
  });
});

describe('claudeState', () => {
  const person = { kind: 'person' as const, name: 'Ana' };
  const claude = { kind: 'claude' as const, name: 'Claude' };
  const thread = (over: Partial<Thread>): Thread => ({
    id: 't_1',
    anchor: { kind: 'canvas', x: 0, y: 0 },
    resolved: false,
    createdAt: '2026-10-29T10:00:00Z',
    messages: [{ id: 'm_1', author: person, body: 'Roomier', createdAt: '2026-10-29T10:00:00Z' }],
    ...over,
  });
  const asked = { at: '2026-10-29T10:01:00Z', by: 'Ana' };
  const answer = { id: 'm_2', author: claude, body: 'Done', createdAt: '2026-10-29T10:02:00Z' };

  it('is waiting once asked, answered once Claude speaks last, and nothing when resolved or never asked', () => {
    expect(claudeState(thread({}))).toBeNull();
    expect(claudeState(thread({ askedClaude: asked }))).toBe('waiting');
    const answered = thread({ askedClaude: asked, messages: [...thread({}).messages, answer] });
    expect(claudeState(answered)).toBe('answered');
    expect(claudeState({ ...answered, resolved: true })).toBeNull();
  });
});

describe('linkedSummary', () => {
  it('counts the edits a thread became by where they stand', () => {
    expect(linkedSummary([])).toBe('');
    expect(linkedSummary(['unsent'])).toBe('1 edit from this thread: 1 not sent');
    expect(linkedSummary(['verified', 'pending', 'verified'])).toBe(
      '3 edits from this thread: 2 verified, 1 waiting for Claude',
    );
  });
});
