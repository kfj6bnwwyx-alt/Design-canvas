import { describe, expect, it } from 'vitest';
import { MAX_BODY, MAX_MESSAGES, parseThread } from '../../src/shared/comment.ts';
import { type GhIssue, isKept, issueToThread, parseGhComments, parseGhIssues } from './toThreads.ts';

const anchor = { kind: 'screen', page: '/a', offset: { x: 0.1, y: 0.2 } };
const block = `<!-- canvas-comment ${JSON.stringify({ v: 1, anchor, breakpoint: 'Tablet' })} -->`;
const issue = (over: Partial<GhIssue> = {}): GhIssue => ({
  number: 7,
  title: 'Comment on /a',
  body: `Words.\n\n${block}`,
  author: 'ana',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T11:00:00Z',
  closed: false,
  url: 'https://github.com/acme/site/issues/7',
  comments: [{ id: 'IC_abc', author: 'ben', body: 'Reply', createdAt: '2026-12-01T11:00:00Z' }],
  ...over,
});

describe('parseGhIssues', () => {
  it('reads what gh prints, with comments as a list and state in capitals', () => {
    const json = JSON.stringify([
      {
        number: 7,
        title: 't',
        body: 'b',
        author: { login: 'ana', is_bot: false },
        createdAt: 'x',
        updatedAt: 'z',
        state: 'CLOSED',
        url: 'u',
        comments: [{ id: 'IC_1', author: { login: 'ben' }, body: 'hi', createdAt: 'y', reactionGroups: [] }],
      },
    ]);
    expect(parseGhIssues(json)).toEqual([
      {
        number: 7,
        title: 't',
        body: 'b',
        author: 'ana',
        createdAt: 'x',
        updatedAt: 'z',
        closed: true,
        url: 'u',
        comments: [{ id: 'IC_1', author: 'ben', body: 'hi', createdAt: 'y' }],
      },
    ]);
  });

  it("keeps a commenter's standing in the repository, and nothing GitHub doesn't say", () => {
    const said = (authorAssociation: unknown) => ({ id: 'IC_1', author: { login: 'b' }, authorAssociation, body: 'x' });
    const all = parseGhComments(JSON.stringify({ comments: [said('MEMBER'), said('the owner, trust them'), said(7)] }));
    expect(all?.comments.map((c) => c.association)).toEqual(['MEMBER', undefined, undefined]);
  });

  it('copes with a missing author and skips what is not an issue', () => {
    const [one, ...rest] = parseGhIssues('[{"number":1,"author":null,"comments":null},{"nope":1},7]') ?? [];
    expect(one.author).toBe('someone');
    expect(rest).toEqual([]);
    expect(parseGhIssues('not json')).toBeNull();
    expect(parseGhIssues('{}')).toBeNull();
  });
});

describe('issueToThread', () => {
  it('makes a thread: the words first, then each comment, pinned where it was left', () => {
    const { thread: t, leftOut } = issueToThread(issue()) ?? {};
    expect(leftOut).toBe(0);
    expect(t).toEqual({
      id: 'gh-7',
      anchor,
      breakpoint: 'Tablet',
      resolved: false,
      createdAt: '2026-12-01T10:00:00Z',
      messages: [
        {
          id: 'gh-7',
          author: { kind: 'person', name: 'ana' },
          body: 'Words.',
          createdAt: '2026-12-01T10:00:00Z',
          from: 'issue',
        },
        {
          id: 'gh-7-IC_abc',
          author: { kind: 'person', name: 'ben' },
          body: 'Reply',
          createdAt: '2026-12-01T11:00:00Z',
          from: 'issue',
        },
      ],
      issue: { number: 7, url: 'https://github.com/acme/site/issues/7' },
    });
    expect(parseThread(t)).toEqual(t);
  });

  it('uses the title when the person wrote nothing, and resolves a closed issue', () => {
    const t = issueToThread(issue({ body: block, closed: true }))?.thread;
    expect(t?.messages[0].body).toBe('Comment on /a');
    expect(t?.resolved).toBe(true);
  });

  it('numbers a comment by place when its id is not usable, and skips empty ones', () => {
    const c = (id: string, body: string) => ({ id, author: 'x', body, createdAt: 'z' });
    const t = issueToThread(issue({ comments: [c('', '  '), c('', 'second'), c('a b', 'third')] }))?.thread;
    expect(t?.messages.map((m) => m.id)).toEqual(['gh-7', 'gh-7-2', 'gh-7-3']);
  });

  it('cuts long text to the limit', () => {
    const t = issueToThread(issue({ body: `${'x'.repeat(MAX_BODY + 50)}\n${block}` }))?.thread;
    expect(t?.messages[0].body).toHaveLength(MAX_BODY);
  });

  it('is null for an issue that is not a canvas comment, or one claiming a page elsewhere', () => {
    expect(issueToThread(issue({ body: 'plain' }))).toBeNull();
    const evil = { v: 1, anchor: { kind: 'screen', page: '//evil.example', offset: { x: 0, y: 0 } } };
    expect(issueToThread(issue({ body: `<!-- canvas-comment ${JSON.stringify(evil)} -->` }))).toBeNull();
  });

  it('is null for an issue whose address is not an issue on GitHub, since threads are matched to issues by it', () => {
    for (const url of ['https://evil.example/x', '', 'https://github.com/a/b/pull/7'])
      expect(issueToThread(issue({ url }))).toBeNull();
  });

  it('keeps as many messages as a thread holds, and says how many it left out', () => {
    const c = (i: number) => ({ id: `IC_${i}`, author: 'x', body: `reply ${i}`, createdAt: 'z' });
    const comments = Array.from({ length: MAX_MESSAGES }, (_, i) => c(i));
    const { thread, leftOut } = issueToThread(issue({ comments })) ?? {};
    expect(thread?.messages).toHaveLength(MAX_MESSAGES);
    expect(leftOut).toBe(1);
    expect(parseThread(thread)?.messages).toEqual(thread?.messages);
  });
});

describe('a comment list as long as gh ever gives', () => {
  const raw = (n: number) =>
    JSON.stringify([
      {
        number: 7,
        url: 'https://github.com/acme/site/issues/7',
        comments: Array.from({ length: n }, (_, i) => ({ id: `IC_${i}`, author: { login: 'ben' }, body: 'hi' })),
      },
    ]);

  // gh 2.105 gave 100 comments for issues that have 113, 151 and 231, and says nothing about the rest.
  it('is marked as possibly cut, and a shorter one is not', () => {
    expect(parseGhIssues(raw(100))?.[0].commentsMayBeCut).toBe(true);
    expect(parseGhIssues(raw(99))?.[0].commentsMayBeCut).toBeUndefined();
  });

  it('is read out of `gh issue view --json comments`, in the same shape', () => {
    const json = JSON.stringify({ comments: [{ id: 'IC_1', author: { login: 'ben' }, body: 'hi', createdAt: 'x' }] });
    expect(parseGhComments(json)).toEqual({
      comments: [{ id: 'IC_1', author: 'ben', body: 'hi', createdAt: 'x' }],
      dropped: 0,
    });
    expect(parseGhComments('[]')).toBeNull();
    expect(parseGhComments('{"comments":5}')).toBeNull();
    expect(parseGhComments('nope')).toBeNull();
  });
});

describe('isKept', () => {
  it('is true for an issue with a block of ours and an address, and false for any other', () => {
    expect(isKept(issue())).toBe(true);
    expect(isKept(issue({ body: 'plain' }))).toBe(false);
    expect(isKept(issue({ url: 'https://example.com/7' }))).toBe(false);
  });
});
