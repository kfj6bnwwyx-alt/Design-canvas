import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../src/shared/activity.ts';
import type { Thread } from '../../src/shared/comment.ts';
import type { Edit } from '../../src/shared/edit.ts';
import type { CommentStore } from '../comments.ts';
import { EditTakes, runTaker } from '../editTakes.ts';
import { handOverEdits, handOverThread, releaseThread, sendTitle } from './handover.ts';

const person: Actor = { kind: 'person', name: 'Sam' };
const claudeActor: Actor = { kind: 'claude', name: 'Claude' };
const thread = {
  id: 't1',
  anchor: { kind: 'canvas', x: 0, y: 0 },
  askedClaude: { at: '2026-10-01T10:00:00Z', by: 'Sam' },
  messages: [{ author: person, body: '@Claude fix this', createdAt: '2026-10-01T10:00:00Z' }],
} as unknown as Thread;

describe('handing work to Claude', () => {
  it('asks when a person asks or mentions it', () => {
    const claude = { ask: vi.fn(() => null) };
    handOverThread(claude, 'asked', thread, person);
    handOverThread(claude, 'replied', thread, person, '@Claude fix this');
    expect(claude.ask).toHaveBeenCalledTimes(2);
    expect(claude.ask.mock.calls[0]).toEqual([expect.objectContaining({ mode: 'change' }), 'thread:t1']);
  });

  it('goes with the model and effort chosen by whoever asked', () => {
    const claude = { ask: vi.fn(() => null) };
    const run = { model: 'haiku', effort: 'low' } as const;
    handOverThread(claude, 'asked', thread, person, undefined, run);
    handOverEdits(claude, person, [], run);
    for (const call of claude.ask.mock.calls)
      expect(call).toEqual([expect.objectContaining({ run }), expect.anything()]);
  });

  it("doesn't for a mention in a thread that isn't marked as asking, as on a document hidden from it", () => {
    const claude = { ask: vi.fn(() => null) };
    handOverThread(claude, 'commented', { ...thread, askedClaude: undefined }, person, '@Claude fix this');
    expect(claude.ask).not.toHaveBeenCalled();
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
    handOverEdits(claude, claudeActor, []);
    expect(claude.ask).not.toHaveBeenCalled();
    handOverEdits(claude, person, [{ id: 'e1', element: { page: '/pricing' } } as Edit]);
    expect(claude.ask.mock.calls).toEqual([[expect.objectContaining({ title: '1 edit on /pricing' }), 'edits']]);
  });
});

describe('what a send is called', () => {
  const on = (page: string) => ({ element: { page } }) as Edit;
  const token = { token: { name: '--brand' } } as unknown as Edit;

  it('counts the edits and says where they are', () => {
    expect(sendTitle([on('/pricing'), on('/pricing'), on('/pricing')])).toBe('3 edits on /pricing');
    expect(sendTitle([on('/'), on('/pricing')])).toBe('2 edits on 2 pages');
    expect(sendTitle([on('/__canvas-draft/checkout')])).toBe('1 edit on the draft checkout');
  });

  it('names no page for a design token, which is every page', () => {
    expect(sendTitle([token])).toBe('1 edit to design tokens');
    expect(sendTitle([token, on('/')])).toBe('2 edits on / and to design tokens');
  });

  it('still says what it is with nothing left to count', () => {
    expect(sendTitle([])).toBe('Edits you sent');
  });
});

describe('a run on a thread being over', () => {
  const store = (t: Partial<Thread> | undefined) =>
    ({ get: vi.fn(() => t), ask: vi.fn(() => Promise.resolve(t)) }) as unknown as CommentStore;
  const asked = { at: '2026-01-01', by: 'Sam' };
  const message = (kind: Actor['kind'], createdAt: string) => ({ author: { kind, name: kind }, createdAt });

  it('lets go of a thread still waiting, so asking again starts a run', () => {
    const said = [message('person', '2026-01-01')] as unknown as Thread['messages'];
    const comments = store({ id: 't1', resolved: false, askedClaude: asked, messages: said });
    releaseThread('thread:t1', comments);
    expect(comments.ask).toHaveBeenCalledWith('t1', false, expect.objectContaining({ kind: 'canvas' }));
  });

  it('leaves one that somebody else has taken, a session or another run, and not its own', () => {
    const said = [message('person', '2026-01-01')] as unknown as Thread['messages'];
    const run = runTaker('r1');
    for (const [holder, released] of [
      [{ id: 's1', name: 'a connected session' }, 0],
      [runTaker('r2'), 0],
      [run, 1],
    ] as const) {
      const comments = store({ id: 't1', resolved: false, askedClaude: asked, messages: said });
      const takes = new EditTakes();
      takes.take('t1', holder);
      releaseThread('thread:t1', comments, { takes, run });
      expect(comments.ask).toHaveBeenCalledTimes(released);
    }
  });

  it('leaves one Claude answered', () => {
    const answered = [message('claude', '2026-01-02')] as unknown as Thread['messages'];
    const comments = store({ id: 't1', resolved: false, askedClaude: asked, messages: answered });
    releaseThread('thread:t1', comments);
    expect(comments.ask).not.toHaveBeenCalled();
  });

  it("ignores requests that aren't about a thread", () => {
    const comments = store(undefined);
    releaseThread('edits', comments);
    expect(comments.get).not.toHaveBeenCalled();
  });
});
