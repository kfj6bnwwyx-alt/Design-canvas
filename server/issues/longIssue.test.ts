// An issue with more than the 100 comments `gh issue list` gives: the rest are read with `gh issue view`.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatComments, parseComments } from '../comments/format.ts';
import { runIssues } from './index.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

const FAKE = path.resolve('fixtures/fake-gh.mjs');
const block = `<!-- canvas-comment ${JSON.stringify({ v: 1, anchor: { kind: 'canvas', x: 1, y: 2 } })} -->`;
let dir: string;
let out: string;
let err: string;

const long = (number: number, comments: number, body = `Words.\n\n---\n${block}\n`) => ({
  number,
  title: 'Comment',
  body,
  author: { login: 'ana' },
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: `2026-12-0${number}T10:00:00Z`,
  state: 'OPEN',
  url: `https://github.com/acme/site/issues/${number}`,
  comments: Array.from({ length: comments }, (_, i) => ({
    id: `IC_${number}_${i}`,
    author: { login: 'ben' },
    body: `r${i}`,
    createdAt: '2026-12-01T11:00:00Z',
  })),
});

function serve(issues: unknown[]): void {
  process.env.CANVAS_FAKE_GH_FILE = path.join(dir, 'issues.json');
  fs.writeFileSync(process.env.CANVAS_FAKE_GH_FILE, JSON.stringify(issues));
  process.env.CANVAS_FAKE_GH_LOG = path.join(dir, 'log');
}

const calls = () =>
  fs
    .readFileSync(process.env.CANVAS_FAKE_GH_LOG ?? '', 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as string[]);
const file = () => path.join(dir, '.canvas', 'comments.json');
const threads = () => parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
const run = (...args: string[]) => runIssues(['--project', dir, '--repo', 'acme/site', ...args]);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-long-'));
  out = '';
  err = '';
  process.env.CANVAS_GH_BIN = FAKE;
  vi.spyOn(process.stdout, 'write').mockImplementation((c) => {
    out += String(c);
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((c) => {
    err += String(c);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const k of ['CANVAS_GH_BIN', 'CANVAS_FAKE_GH_FILE', 'CANVAS_FAKE_GH_LOG', 'CANVAS_FAKE_GH_FAIL_ON'])
    delete process.env[k];
  delete process.env.CANVAS_FAKE_GH_VIEW_FAIL_WITH;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('an issue with more comments than gh issue list gives', () => {
  it('reads all of them, only for the issues that need it, with no caveat', async () => {
    // 5: ours, 231 comments. 4: ours, exactly 100 (so the list can't tell). 3: ours, 3 comments. 2: not ours, 150.
    serve([long(5, 231), long(4, 100), long(3, 3), long(2, 150, 'plain')]);
    expect(await run()).toBe(0);
    const views = calls().filter((a) => a[1] === 'view');
    expect(views.map((a) => a[2])).toEqual([
      'https://github.com/acme/site/issues/5',
      'https://github.com/acme/site/issues/4',
    ]);
    expect(out).toContain('Threads added: 3. Messages added: 337.');
    expect(out).not.toMatch(/incomplete|may not have been read/);
    expect(threads().find((t) => t.id === 'gh-5')?.messages).toHaveLength(232);
    expect(threads().find((t) => t.id === 'gh-4')?.messages).toHaveLength(101);
    expect(err).toContain('Reading the rest of the comments of #5 (1 of 2 issues with more than 100)…');
    expect(err).toContain('(2 of 2 issues');
  });

  it('names an issue it could not finish, keeps what the list gave, and still pulls the rest', async () => {
    serve([long(5, 231), long(4, 150), long(3, 2)]);
    process.env.CANVAS_FAKE_GH_FAIL_ON = 'view:5';
    expect(await run()).toBe(0);
    expect(out).toContain('1 issue may be incomplete (#5)');
    expect(out).toContain('Run again to read them.');
    expect(threads().find((t) => t.id === 'gh-5')?.messages).toHaveLength(101);
    expect(threads().find((t) => t.id === 'gh-4')?.messages).toHaveLength(151);
    expect(threads().find((t) => t.id === 'gh-3')?.messages).toHaveLength(3);
    // The next run, with gh working, adds the rest and the line goes.
    delete process.env.CANVAS_FAKE_GH_FAIL_ON;
    out = '';
    expect(await run()).toBe(0);
    expect(out).toContain('Messages added: 131.');
    expect(out).not.toContain('incomplete');
    expect(threads().find((t) => t.id === 'gh-5')?.messages).toHaveLength(232);
  });

  it('stops asking once gh says it is rate limited, and names every issue not read', async () => {
    serve([long(5, 231), long(4, 150), long(3, 120)]);
    process.env.CANVAS_FAKE_GH_FAIL_ON = 'view';
    process.env.CANVAS_FAKE_GH_VIEW_FAIL_WITH = 'HTTP 403: API rate limit exceeded';
    expect(await run()).toBe(0);
    expect(calls().filter((a) => a[1] === 'view')).toHaveLength(1);
    expect(out).toContain('3 issues may be incomplete (#5, #4, #3)');
    expect(out).toContain('too many requests');
  });

  it('writes nothing with --check, though it reads', async () => {
    serve([long(5, 231)]);
    expect(await run('--check')).toBe(0);
    expect(out).toContain('Messages to add: 232.');
    expect(fs.existsSync(file())).toBe(false);
  });

  describe('--push after reading more', () => {
    it('posts only what was written here, never the issue’s own comments, however many were read', async () => {
      serve([long(5, 231)]);
      await run();
      const [thread] = threads();
      thread.messages.push({ id: 'm_mine', author: { kind: 'person', name: 'Me' }, body: 'Thanks.', createdAt: 'x' });
      fs.writeFileSync(file(), formatComments([thread]));
      out = '';
      expect(await run('--push')).toBe(0);
      const posts = calls().filter((a) => a[1] === 'comment' || a[1] === 'close');
      expect(posts).toEqual([['issue', 'comment', 'https://github.com/acme/site/issues/5', '--body', 'Thanks.']]);
      // Pulled again, with the same 231 read: no message is added twice and nothing is posted twice.
      out = '';
      expect(await run('--push')).toBe(0);
      expect(out).toContain('Messages added: 0.');
      expect(out).toContain('Nothing to post');
      expect(calls().filter((a) => a[1] === 'comment')).toHaveLength(1);
      expect(threads()[0].messages).toHaveLength(233);
    });

    it('does not post the comments that were read late, when the first pull had only 100 of them', async () => {
      serve([long(5, 231)]);
      process.env.CANVAS_FAKE_GH_FAIL_ON = 'view';
      await run();
      expect(threads()[0].messages).toHaveLength(101);
      delete process.env.CANVAS_FAKE_GH_FAIL_ON;
      expect(await run('--push')).toBe(0);
      expect(threads()[0].messages).toHaveLength(232);
      expect(out).toContain('Nothing to post');
      expect(calls().filter((a) => a[1] === 'comment' || a[1] === 'close')).toEqual([]);
    });
  });
});
