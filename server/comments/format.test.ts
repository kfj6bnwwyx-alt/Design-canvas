import { describe, expect, it } from 'vitest';
import type { CommentAnchor } from '../../src/shared/comment.ts';
import { formatComments, parseComments, storedThreads } from './format.ts';

const ana = { kind: 'person' as const, name: 'Ana' };
const header: CommentAnchor = {
  kind: 'element',
  page: '/orders',
  selector: '.card > .header',
  text: 'Recent orders',
  html: '<div class="header">Recent orders</div>',
  offset: { x: 0.5, y: 0.25 },
};

describe('parseComments', () => {
  it('reads a file only in its own version, skipping entries whose key and id disagree', () => {
    const t = {
      id: 't_1',
      anchor: header,
      resolved: false,
      createdAt: 'x',
      messages: [{ id: 'm', author: ana, body: 'b', createdAt: 'x' }],
    };
    expect(parseComments(JSON.stringify({ version: 1, threads: { t_1: t, t_2: t } }))).toEqual([t]);
    // Not ours to read: null, so the store keeps what it has rather than emptying.
    expect(parseComments(JSON.stringify({ version: 2, threads: { t_1: t } }))).toBeNull();
    expect(parseComments('not json')).toBeNull();
    expect(parseComments('null')).toBeNull();
  });
});

describe('storedThreads', () => {
  it('counts what the file holds, whether or not each can be read', () => {
    expect(storedThreads('{"version":1,"threads":{"a":{},"b":{}}}')).toBe(2);
    expect(storedThreads('not json')).toBe(0);
  });
});

describe('a thread pulled from an issue', () => {
  const thread = {
    id: 'gh-12',
    anchor: header,
    resolved: false,
    createdAt: '2026-12-01T00:00:00Z',
    messages: [
      {
        id: 'gh-12',
        author: ana,
        body: 'b',
        createdAt: '2026-12-01T00:00:00Z',
        from: 'issue' as const,
        association: 'MEMBER' as const,
      },
    ],
    issue: { number: 12, url: 'https://github.com/acme/site/issues/12' },
  };

  it('keeps where it came from through the file', () => {
    expect(parseComments(formatComments([thread]))).toEqual([thread]);
  });

  it('keeps that the issue was closed', () => {
    const closed = { ...thread, issue: { ...thread.issue, closed: true as const } };
    expect(parseComments(formatComments([closed]))).toEqual([closed]);
  });

  it('drops an issue reference that is not a GitHub issue address', () => {
    for (const url of ['https://evil.example/a/b/issues/1', 'javascript:alert(1)', 'https://github.com/a/b/pull/1']) {
      const text = formatComments([{ ...thread, issue: { number: 12, url } }]);
      expect(parseComments(text)?.[0].issue).toBeUndefined();
    }
    const text = formatComments([{ ...thread, issue: { number: -1, url: thread.issue.url } }]);
    expect(parseComments(text)?.[0].issue).toBeUndefined();
  });
});
