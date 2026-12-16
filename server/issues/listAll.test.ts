import { describe, expect, it } from 'vitest';
import { listIssues, MAX_WINDOWS, oldestUpdate } from './listAll.ts';
import type { GhIssue } from './toThreads.ts';

const at = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString();
const raw = (i: number, updatedAt = at(i)) => ({
  number: i + 1,
  url: `https://github.com/a/b/issues/${i + 1}`,
  updatedAt,
});

/** A repository of `n` issues, answering as GitHub's search does: the most recently updated first, `limit` at most. */
function repository(n: number, updated: (i: number) => string = at) {
  const calls: string[][] = [];
  const list = async (args: string[]) => {
    calls.push(args);
    const search = args[args.indexOf('--search') + 1];
    const by = /updated:<=(\S+)/.exec(search)?.[1] ?? /\.\.(\S+)/.exec(search)?.[1];
    const from = /updated:>=(\S+)/.exec(search)?.[1] ?? /updated:(\S+?)\.\./.exec(search)?.[1];
    const limit = Number(args[args.indexOf('--limit') + 1]);
    const all = Array.from({ length: n }, (_, i) => raw(i, updated(i)));
    const kept = all.filter((i) => (!by || i.updatedAt <= by) && (!from || i.updatedAt >= from));
    const page = kept.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, limit);
    return { code: 0, stdout: JSON.stringify(page), stderr: '' };
  };
  return { list, calls };
}

describe('listIssues', () => {
  it('asks only for the issues updated since a time, and for a window of them with both ends', async () => {
    const { list, calls } = repository(25);
    const listed = await listIssues('a/b', list, 10, () => {}, at(8));
    expect('issues' in listed && listed.issues).toHaveLength(17);
    expect(calls[0][calls[0].indexOf('--search') + 1]).toBe(`sort:updated-desc updated:>=${at(8)}`);
    expect(calls[1][calls[1].indexOf('--search') + 1]).toBe(`sort:updated-desc updated:${at(8)}..${at(15)}`);
  });

  it('asks once when the first answer is short', async () => {
    const { list, calls } = repository(7);
    const listed = await listIssues('a/b', list, 10);
    expect('issues' in listed && listed.issues).toHaveLength(7);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('sort:updated-desc');
  });

  it('reads on from the oldest update of a full answer, and never reads an issue twice', async () => {
    const { list, calls } = repository(25);
    const listed = await listIssues('a/b', list, 10);
    if (!('issues' in listed)) throw new Error('no issues');
    expect(listed.issues).toHaveLength(25);
    expect(new Set(listed.issues.map((i) => i.url)).size).toBe(25);
    expect(listed.stoppedBecause).toBeUndefined();
    expect(calls).toHaveLength(3);
    expect(calls[1][calls[1].indexOf('--search') + 1]).toBe(`sort:updated-desc updated:<=${at(15)}`);
  });

  it('says how many it has read each time it goes on to an older window, and not when the first is all there is', async () => {
    const told: number[] = [];
    await listIssues('a/b', repository(25).list, 10, (read) => told.push(read));
    expect(told).toEqual([10, 19]);
    const none: number[] = [];
    await listIssues('a/b', repository(7).list, 10, (read) => none.push(read));
    expect(none).toEqual([]);
  });

  it('stops, and says so, after the most windows it reads', async () => {
    const { list } = repository(500);
    const listed = await listIssues('a/b', list, 10);
    expect(listed).toMatchObject({ windows: MAX_WINDOWS, stoppedBecause: 'windows' });
  });

  it('stops when a whole window was updated at one moment, which the next would only repeat', async () => {
    const { list } = repository(30, () => at(0));
    expect(await listIssues('a/b', list, 10)).toMatchObject({ stoppedBecause: 'stuck' });
  });

  it('stops when gh does not say when issues were updated', async () => {
    const list = async () => ({
      code: 0,
      stdout: JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ ...raw(i), updatedAt: undefined }))),
      stderr: '',
    });
    expect(await listIssues('a/b', list, 10)).toMatchObject({ stoppedBecause: 'undated', windows: 1 });
  });

  it('gives what went wrong when gh fails or answers with something else', async () => {
    expect(await listIssues('a/b', async () => ({ code: 1, stdout: '', stderr: 'boom' }), 10)).toEqual({
      problem: 'gh failed: boom',
    });
    expect(await listIssues('a/b', async () => ({ code: 0, stdout: '{}', stderr: '' }), 10)).toEqual({
      problem: "gh gave back something that isn't a list of issues.",
    });
  });
});

describe('oldestUpdate', () => {
  it('is the earliest time, or null when any issue has none', () => {
    const issue = (updatedAt: string) => ({ updatedAt }) as GhIssue;
    expect(oldestUpdate([issue('2026-02-01T00:00:00Z'), issue('2026-01-01T00:00:00Z')])).toBe('2026-01-01T00:00:00Z');
    expect(oldestUpdate([issue('2026-02-01T00:00:00Z'), issue('')])).toBeNull();
    expect(oldestUpdate([])).toBeNull();
  });
});
