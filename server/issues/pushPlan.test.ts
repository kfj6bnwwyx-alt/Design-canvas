import { describe, expect, it } from 'vitest';
import type { CommentMessage, Thread } from '../../src/shared/comment.ts';
import { closeKey, commentKey, ghArgsFor, planPush } from './pushPlan.ts';

const URL12 = 'https://github.com/acme/site/issues/12';
const person = (id: string, body: string): CommentMessage => ({
  id,
  author: { kind: 'person', name: 'ana' },
  body,
  createdAt: '2026-12-01T00:00:00Z',
});
const claude = (id: string): CommentMessage => ({
  id,
  author: { kind: 'claude', name: 'Claude' },
  body: 'Done.',
  createdAt: '2026-12-01T00:00:00Z',
});

const thread = (over: Partial<Thread> = {}): Thread => ({
  id: 'gh-12',
  anchor: { kind: 'canvas', x: 0, y: 0 },
  resolved: false,
  createdAt: '2026-12-01T00:00:00Z',
  messages: [person('gh-12', 'First'), person('gh-12-1', 'Agreed')],
  issue: { number: 12, url: URL12 },
  ...over,
});

describe('planPush', () => {
  it('posts nothing for what came from the issue itself', () => {
    expect(planPush([thread()], 'acme/site', [])).toEqual({ posts: [], notPosted: 0 });
  });

  it('posts nothing marked as from an issue, whatever its id', () => {
    const t = thread({ messages: [{ ...person('m_1', 'Not mine'), from: 'issue' }] });
    expect(planPush([t], 'acme/site', []).posts).toEqual([]);
  });

  it('posts a person’s reply, and says how many of Claude’s it leaves', () => {
    const t = thread({ messages: [person('gh-12', 'First'), person('m_1', 'On it'), claude('m_2')] });
    const plan = planPush([t], 'acme/site', []);
    expect(plan.posts).toEqual([
      { kind: 'comment', key: commentKey(URL12, 'm_1'), thread: 'gh-12', issue: URL12, body: 'On it' },
    ]);
    expect(plan.notPosted).toBe(1);
  });

  it('does not post what was posted before', () => {
    const t = thread({ messages: [person('gh-12', 'First'), person('m_1', 'On it')] });
    expect(planPush([t], 'acme/site', [commentKey(URL12, 'm_1')]).posts).toEqual([]);
  });

  it('closes the issue of a thread marked complete, after its replies, once', () => {
    const t = thread({ resolved: true, messages: [person('gh-12', 'First'), person('m_1', 'Fixed')] });
    expect(planPush([t], 'acme/site', []).posts.map((p) => p.kind)).toEqual(['comment', 'close']);
    expect(planPush([t], 'acme/site', [closeKey(URL12)]).posts.map((p) => p.kind)).toEqual(['comment']);
  });

  it('does not close an issue already closed, or one of a thread that is open', () => {
    expect(
      planPush([thread({ resolved: true, issue: { number: 12, url: URL12, closed: true } })], 'acme/site', []),
    ).toEqual({
      posts: [],
      notPosted: 0,
    });
    expect(planPush([thread()], 'acme/site', []).posts).toEqual([]);
  });

  it('never posts to another repository, or for a thread with no issue', () => {
    const t = thread({ messages: [person('m_1', 'Hi')] });
    expect(planPush([t], 'other/repo', []).posts).toEqual([]);
    expect(planPush([{ ...t, issue: undefined }], 'acme/site', []).posts).toEqual([]);
  });
});

describe('ghArgsFor', () => {
  it('names the issue by its address', () => {
    expect(ghArgsFor({ kind: 'comment', key: 'k', thread: 't', issue: URL12, body: 'Hi' })).toEqual([
      'issue',
      'comment',
      URL12,
      '--body',
      'Hi',
    ]);
    expect(ghArgsFor({ kind: 'close', key: 'k', thread: 't', issue: URL12 })).toEqual(['issue', 'close', URL12]);
  });
});
