import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../src/shared/activity.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { handOverEdits, handOverThread } from './handover.ts';

const person: Actor = { kind: 'person', name: 'Sam' };
const claudeActor: Actor = { kind: 'claude', name: 'Claude' };
const thread = {
  id: 't1',
  anchor: { kind: 'canvas', x: 0, y: 0 },
  messages: [{ author: person, body: '@Claude fix this', createdAt: 0 }],
} as unknown as Thread;

describe('handing work to Claude', () => {
  it('asks when a person asks or mentions it', () => {
    const claude = { ask: vi.fn(() => null) };
    handOverThread(claude, 'asked', thread, person);
    handOverThread(claude, 'replied', thread, person, '@Claude fix this');
    expect(claude.ask).toHaveBeenCalledTimes(2);
    expect(claude.ask.mock.calls[0]).toEqual([expect.objectContaining({ mode: 'change' }), 'thread:t1']);
  });

  it("doesn't for a plain reply, a deletion, or Claude's own words", () => {
    const claude = { ask: vi.fn(() => null) };
    handOverThread(claude, 'replied', thread, person, 'Thanks');
    handOverThread(claude, 'deleted', thread, person);
    handOverThread(claude, 'replied', thread, claudeActor, '@Claude done');
    expect(claude.ask).not.toHaveBeenCalled();
  });

  it('only starts on edits a person sent', () => {
    const claude = { ask: vi.fn(() => null) };
    handOverEdits(claude, claudeActor);
    expect(claude.ask).not.toHaveBeenCalled();
    handOverEdits(claude, person);
    expect(claude.ask).toHaveBeenCalledOnce();
  });
});
