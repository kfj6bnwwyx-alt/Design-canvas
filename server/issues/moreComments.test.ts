import { describe, expect, it } from 'vitest';
import type { RunResult } from './gh.ts';
import { completeComments, needsMore } from './moreComments.ts';
import type { GhIssue } from './toThreads.ts';

const block = `<!-- canvas-comment ${JSON.stringify({ v: 1, anchor: { kind: 'canvas', x: 1, y: 2 } })} -->`;
const comment = (i: number) => ({ id: `IC_${i}`, author: 'ben', body: `r${i}`, createdAt: 'x' });
const issue = (number: number, over: Partial<GhIssue> = {}): GhIssue => ({
  number,
  title: 'Comment',
  body: `Words.\n\n---\n${block}\n`,
  author: 'ana',
  createdAt: 'x',
  updatedAt: 'x',
  closed: false,
  url: `https://github.com/acme/site/issues/${number}`,
  comments: Array.from({ length: 100 }, (_, i) => comment(i)),
  commentsMayBeCut: true,
  ...over,
});

const ok = (n: number): RunResult => ({
  code: 0,
  stdout: JSON.stringify({
    comments: Array.from({ length: n }, (_, i) => ({ id: `IC_${i}`, author: { login: 'ben' }, body: `r${i}` })),
  }),
  stderr: '',
});
const bad = (stderr: string): RunResult => ({ code: 1, stdout: '', stderr });

describe('needsMore', () => {
  it('is for an issue of ours whose list stopped at the cap, and no other', () => {
    expect(needsMore(issue(1))).toBe(true);
    expect(needsMore(issue(2, { commentsMayBeCut: undefined }))).toBe(false);
    expect(needsMore(issue(3, { body: 'plain' }))).toBe(false);
  });
});

describe('completeComments', () => {
  it('reads the rest of only the issues that need it, by address', async () => {
    const asked: string[][] = [];
    const quiet = issue(2, { commentsMayBeCut: undefined, comments: [] });
    const done = await completeComments([issue(1), quiet], 'acme/site', async (a) => {
      asked.push(a);
      return ok(231);
    });
    expect(asked).toEqual([['issue', 'view', 'https://github.com/acme/site/issues/1', '--json', 'comments']]);
    expect(done.incomplete).toEqual([]);
    expect(done.issues[0].comments).toHaveLength(231);
    expect(done.issues[0].commentsMayBeCut).toBeUndefined();
    expect(done.issues[1].comments).toEqual([]);
  });

  it('keeps an issue as the list gave it, and names it, when its read fails, and goes on to the others', async () => {
    const gone = bad('GraphQL: Could not resolve to an issue or pull request with the number of 1.');
    const done = await completeComments([issue(1), issue(2)], 'acme/site', async (a) =>
      a[2].endsWith('/1') ? gone : ok(120),
    );
    expect(done.incomplete).toEqual([{ number: 1, problem: expect.stringContaining('gh failed') }]);
    expect(done.issues[0].comments).toHaveLength(100);
    expect(done.issues[0].commentsMayBeCut).toBe(true);
    expect(done.issues[1].comments).toHaveLength(120);
  });

  it('stops asking after a failure every issue would have, naming the rest with its reason', async () => {
    let calls = 0;
    const done = await completeComments([issue(1), issue(2), issue(3)], 'acme/site', async () => {
      calls++;
      return bad('gh: API rate limit exceeded');
    });
    expect(calls).toBe(1);
    expect(done.incomplete.map((i) => i.number)).toEqual([1, 2, 3]);
    expect(done.incomplete[2].problem).toMatch(/too many requests/);
  });

  it('names an issue whose answer is not comments, or is shorter than the list was', async () => {
    const done = await completeComments([issue(1), issue(2)], 'acme/site', async (a) =>
      a[2].endsWith('/1') ? { code: 0, stdout: '{"x":1}', stderr: '' } : ok(90),
    );
    expect(done.incomplete.map((i) => i.number)).toEqual([1, 2]);
  });

  it('says which of how many it is reading', async () => {
    const told: string[] = [];
    await completeComments(
      [issue(1), issue(2)],
      'a/b',
      async () => ok(101),
      (i, at, of) => told.push(`${i.number} ${at}/${of}`),
    );
    expect(told).toEqual(['1 1/2', '2 2/2']);
  });
});
