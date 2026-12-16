// The fake `gh` has to refuse what the real one refuses, or a test passes on arguments that fail for a person. Each
// case here was checked against gh 2.105 and a large public repository.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listArgs } from './gh.ts';

const FAKE = path.resolve('fixtures/fake-gh.mjs');
let dir: string;
let file: string;

const stamp = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString();
const issue = (i: number, state = 'OPEN') => ({
  number: i,
  title: `t${i}`,
  state,
  updatedAt: stamp(i),
  url: `https://github.com/a/b/issues/${i}`,
  labels: [],
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-fakegh-'));
  file = path.join(dir, 'issues.json');
  fs.writeFileSync(
    file,
    JSON.stringify(Array.from({ length: 1500 }, (_, i) => issue(i + 1, i % 2 ? 'CLOSED' : 'OPEN'))),
  );
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function gh(...args: string[]) {
  const r = spawnSync(process.execPath, [FAKE, 'issue', 'list', ...args], {
    encoding: 'utf8',
    env: { ...process.env, CANVAS_FAKE_GH_FILE: file },
  });
  return {
    code: r.status,
    out: r.stdout,
    err: r.stderr,
    json: () => JSON.parse(r.stdout) as Array<Record<string, unknown>>,
  };
}

describe('the fake gh issue list', () => {
  it('takes the arguments the canvas builds, giving as many as asked, the most recently updated first', () => {
    const r = gh(...listArgs('a/b', undefined, 5).slice(2));
    expect(r.code).toBe(0);
    expect(r.json().map((i) => i.number)).toEqual([1500, 1499, 1498, 1497, 1496]);
  });

  it('gives at most 1000, as gh does when asked for more', () => {
    expect(gh('--state', 'all', '--limit', '1001', '--json', 'number').json()).toHaveLength(1000);
  });

  it('refuses a limit that is not one or more', () => {
    for (const bad of ['0', '-3', 'x']) {
      const r = gh('--limit', bad, '--json', 'number');
      expect([r.code, r.err.trim()]).toEqual([1, `invalid limit: ${bad}`]);
    }
  });

  it('gives only the fields asked for, and refuses one gh does not have, listing those it does', () => {
    expect(Object.keys(gh('--state', 'all', '--limit', '1', '--json', 'number,url').json()[0]).sort()).toEqual([
      'number',
      'url',
    ]);
    const r = gh('--limit', '1', '--json', 'number,bogus');
    expect(r.code).toBe(1);
    expect(r.err).toContain('Unknown JSON field: "bogus"\nAvailable fields:\n  assignees\n');
    expect(r.out).toBe('');
  });

  it('lists only open issues unless told `--state all`', () => {
    const open = gh('--limit', '1000', '--json', 'number,state').json();
    expect(new Set(open.map((i) => i.state))).toEqual(new Set(['OPEN']));
    expect(open).toHaveLength(750);
    expect(gh('--state', 'all', '--limit', '1000', '--json', 'number').json()).toHaveLength(1000);
  });

  it('reads `updated:<=` as inclusive, so the issue that ended a window is the first of the next', () => {
    const first = gh(
      '--state',
      'all',
      '--search',
      'sort:updated-desc',
      '--limit',
      '1000',
      '--json',
      'number,updatedAt',
    ).json();
    const oldest = String(first[first.length - 1].updatedAt);
    const next = gh(
      '--state',
      'all',
      '--search',
      `sort:updated-desc updated:<=${oldest}`,
      '--limit',
      '1000',
      '--json',
      'number,updatedAt',
    );
    expect(next.json()[0].number).toBe(first[first.length - 1].number);
    expect(next.json()).toHaveLength(501);
  });

  it('reads `updated:>=` as inclusive, and `from..to` as both ends included', () => {
    const since = gh(
      '--state',
      'all',
      '--search',
      `sort:updated-desc updated:>=${stamp(1490)}`,
      '--limit',
      '1000',
      '--json',
      'number',
    );
    expect(since.json().map((i) => i.number)).toEqual([
      1500, 1499, 1498, 1497, 1496, 1495, 1494, 1493, 1492, 1491, 1490,
    ]);
    const between = gh(
      '--state',
      'all',
      '--search',
      `sort:updated-desc updated:${stamp(10)}..${stamp(12)}`,
      '--limit',
      '1000',
      '--json',
      'number',
    );
    expect(between.json().map((i) => i.number)).toEqual([12, 11, 10]);
  });

  it('keeps nothing for a time that is not one, without failing', () => {
    const r = gh(
      '--state',
      'all',
      '--search',
      'sort:updated-desc updated:<=notadate',
      '--limit',
      '5',
      '--json',
      'number',
    );
    expect([r.code, r.json()]).toEqual([0, []]);
  });

  // gh 2.105 against a large public repository: `issue list --json comments` gave 100 of an issue's 113, 151 and 231,
  // and `issue view <number or address> --json comments` gave all of them, in the same shape and the same order.
  describe('comments past 100', () => {
    const withComments = (n: number) => ({
      ...issue(1),
      comments: Array.from({ length: n }, (_, i) => ({ id: `IC_${i}`, author: { login: 'ben' }, body: `r${i}` })),
    });
    const view = (...args: string[]) => {
      const r = spawnSync(process.execPath, [FAKE, 'issue', 'view', ...args], {
        encoding: 'utf8',
        env: { ...process.env, CANVAS_FAKE_GH_FILE: file },
      });
      return { code: r.status, out: r.stdout, err: r.stderr };
    };
    beforeEach(() => fs.writeFileSync(file, JSON.stringify([withComments(231), { ...issue(2), comments: [] }])));

    it('gives 100 comments of an issue in a list, however many it has', () => {
      const listed = gh('--state', 'all', '--limit', '5', '--json', 'number,comments').json();
      expect(listed.map((i) => (i.comments as unknown[]).length)).toEqual([0, 100]);
    });

    it('gives every comment of one issue, by number or by address, with only the fields asked for', () => {
      for (const target of ['1', 'https://github.com/a/b/issues/1']) {
        const r = view(target, '--json', 'comments');
        expect(r.code).toBe(0);
        const got = JSON.parse(r.out) as { comments: Array<{ id: string }> };
        expect(Object.keys(got)).toEqual(['comments']);
        expect(got.comments).toHaveLength(231);
        expect(got.comments[100].id).toBe('IC_100');
      }
    });

    it('refuses an issue that is not there and a field gh does not have, as gh does', () => {
      const gone = view('99', '--json', 'comments');
      expect([gone.code, gone.err.trim()]).toEqual([
        1,
        'GraphQL: Could not resolve to an issue or pull request with the number of 99. (repository.issue)',
      ]);
      expect(view('1', '--json', 'bogus').err).toContain('Unknown JSON field: "bogus"');
    });
  });
});
