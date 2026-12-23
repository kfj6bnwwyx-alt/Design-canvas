import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVITATION, issueUrl } from '../../src/shared/issueComment.ts';
import { formatComments, parseComments } from '../comments/format.ts';
import { runIssues } from './index.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

const FAKE = path.resolve('fixtures/fake-gh.mjs');
let dir: string;
let out: string;
let err: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-issues-'));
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
  for (const k of [
    'CANVAS_GH_BIN',
    'CANVAS_FAKE_GH_FAIL',
    'CANVAS_FAKE_GH_LOG',
    'CANVAS_FAKE_GH_FILE',
    'CANVAS_FAKE_GH_FAIL_ON',
  ])
    delete process.env[k];
  fs.rmSync(dir, { recursive: true, force: true });
});

const file = () => path.join(dir, '.canvas', 'comments.json');
const run = (...args: string[]) => runIssues(['--project', dir, '--repo', 'acme/site', ...args]);

describe('runIssues', () => {
  it('pulls canvas issues in as threads, labelled or not, and says how many others it left', async () => {
    expect(await run()).toBe(0);
    expect(out).toContain('Read 3 issues.');
    expect(out).toContain('Threads added: 2. Messages added: 3.');
    expect(out).toContain('1 issue had no canvas comment in it, and was left alone.');
    const [t, stranger] = parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
    expect(t).toMatchObject({ id: 'gh-12', breakpoint: 'Mobile', resolved: false, issue: { number: 12 } });
    expect(t.messages.map((m) => m.body)).toEqual(['The price is hard to find.', 'Agreed.']);
    // Someone who may not label issues there: GitHub drops the label from the link, and the comment still comes back.
    expect(stranger).toMatchObject({ id: 'gh-14', issue: { number: 14 } });
  });

  it('pulls a comment left on a document of a published board back onto that document', async () => {
    const link = issueUrl('https://github.com/acme/site', {
      anchor: { kind: 'doc', slug: 'pricing' },
      screen: 'The canvas',
      document: 'Pricing plans',
      board: 'https://acme.test/board/',
    });
    const body = (new URL(link).searchParams.get('body') ?? '').replace(INVITATION, 'Prices are out of date');
    process.env.CANVAS_FAKE_GH_FILE = path.join(dir, 'doc.json');
    const issue = { number: 21, title: 'Comment on Document · pricing', body, author: { login: 'ana' }, state: 'OPEN' };
    const times = { createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' };
    const url = 'https://github.com/acme/site/issues/21';
    fs.writeFileSync(process.env.CANVAS_FAKE_GH_FILE, JSON.stringify([{ ...issue, ...times, url, comments: [] }]));
    expect(await run()).toBe(0);
    const [thread] = parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
    expect(thread).toMatchObject({ id: 'gh-21', anchor: { kind: 'doc', slug: 'pricing' } });
    expect(thread.messages.map((m) => m.body)).toEqual(['Prices are out of date']);
  });

  it('puts a comment left before its document was renamed on the new name, known by the card', async () => {
    const link = issueUrl('https://github.com/acme/site', {
      anchor: { kind: 'doc', slug: 'pricing' },
      card: 'd_pricing',
      screen: 'The canvas',
      document: 'Pricing plans',
    });
    const body = (new URL(link).searchParams.get('body') ?? '').replace(INVITATION, 'Prices are out of date');
    process.env.CANVAS_FAKE_GH_FILE = path.join(dir, 'doc.json');
    const issue = { number: 21, title: 'Comment', body, author: { login: 'ana' }, state: 'OPEN', comments: [] };
    const times = { createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' };
    const url = 'https://github.com/acme/site/issues/21';
    fs.writeFileSync(process.env.CANVAS_FAKE_GH_FILE, JSON.stringify([{ ...issue, ...times, url }]));
    // Since the board was published the document was renamed, and its card followed.
    fs.mkdirSync(path.join(dir, '.canvas'), { recursive: true });
    const card = { id: 'd_pricing', slug: 'plans', x: 0, y: 0, width: 320 };
    const frame = { id: 'f_1', path: '/', device: 'Mobile', x: 0, y: 0 };
    const board = { version: 1, frames: [frame], notes: [], connectors: [], docs: [card] };
    fs.writeFileSync(path.join(dir, '.canvas', 'board.json'), JSON.stringify(board));
    expect(await run()).toBe(0);
    const [thread] = parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
    expect(thread.anchor).toEqual({ kind: 'doc', slug: 'plans' });
  });

  it('asks gh for every issue of the repository, most recently updated first, filtered by no label', async () => {
    process.env.CANVAS_FAKE_GH_LOG = path.join(dir, 'log');
    await run();
    const args: string[] = JSON.parse(fs.readFileSync(process.env.CANVAS_FAKE_GH_LOG, 'utf8'));
    expect(args).toEqual(
      expect.arrayContaining([
        '--repo',
        'acme/site',
        '--state',
        'all',
        '--search',
        'sort:updated-desc',
        '--limit',
        '1000',
      ]),
    );
    expect(args).not.toContain('--label');
  });

  it('says when it read as many issues as it reads at once', async () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({
      number: i + 1,
      body: 'plain',
      url: `https://github.com/acme/site/issues/${i + 1}`,
    }));
    process.env.CANVAS_FAKE_GH_FILE = path.join(dir, 'many.json');
    fs.writeFileSync(process.env.CANVAS_FAKE_GH_FILE, JSON.stringify(many));
    expect(await run('--check')).toBe(0);
    expect(out).toMatch(/didn't say when issues were updated, so it couldn't read past the first 1000/);
  });

  it('reads past the first 1,000 issues in windows of time, and finds the old ones', async () => {
    const stamp = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString();
    const block = `<!-- canvas-comment ${JSON.stringify({ v: 1, anchor: { kind: 'canvas', x: 1, y: 2 } })} -->`;
    const many = Array.from({ length: 2300 }, (_, i) => ({
      number: i + 1,
      title: 'Comment',
      body: i % 100 === 0 ? `Old words.\n\n---\n${block}\n` : 'plain',
      author: { login: 'ana' },
      createdAt: stamp(i),
      updatedAt: stamp(i),
      state: 'OPEN',
      url: `https://github.com/acme/site/issues/${i + 1}`,
      comments: [],
    }));
    process.env.CANVAS_FAKE_GH_FILE = path.join(dir, 'many.json');
    fs.writeFileSync(process.env.CANVAS_FAKE_GH_FILE, JSON.stringify(many));
    expect(await run('--check')).toBe(0);
    expect(out).toContain('Would read 2300 issues.');
    expect(out).toContain('Threads to add: 23.');
    expect(out).not.toMatch(/weren't read/);
    // A long read says it is going on, on stderr so the summary stays what a script reads.
    expect(err).toContain('Read 1000 issues so far; reading older ones…');
    expect(out).not.toContain('so far');
  });

  const issuesFile = () => path.join(dir, '.canvas', 'issues.json');

  it('remembers the issues it pulled, one to a line, and adds none again that was deleted here', async () => {
    await run();
    expect(fs.readFileSync(issuesFile(), 'utf8')).toBe(
      '{\n  "version": 3,\n  "pulled": [\n    "https://github.com/acme/site/issues/12",\n    "https://github.com/acme/site/issues/14"\n  ],\n  "since": {\n    "acme/site": "2026-12-10T10:00:00Z"\n  }\n}\n',
    );
    fs.writeFileSync(file(), '{"version":1,"threads":{}}\n');
    out = '';
    expect(await run('--all')).toBe(0);
    expect(out).toContain('Threads added: 0.');
    expect(out).toContain('Not added again, since their threads were deleted here: 2.');
    expect(parseComments(fs.readFileSync(file(), 'utf8'))).toEqual([]);
  });

  describe('reading only what changed', () => {
    const logged = (): string[][] =>
      fs
        .readFileSync(process.env.CANVAS_FAKE_GH_LOG as string, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l));
    const searches = () => logged().map((a) => a[a.indexOf('--search') + 1]);
    const marks = () => JSON.parse(fs.readFileSync(issuesFile(), 'utf8')).since;

    beforeEach(() => {
      process.env.CANVAS_FAKE_GH_LOG = path.join(dir, 'log');
    });

    it('remembers the newest update of a complete pull, and the next asks only for issues updated since, ten minutes earlier', async () => {
      await run();
      expect(marks()).toEqual({ 'acme/site': '2026-12-10T10:00:00Z' });
      expect(JSON.parse(fs.readFileSync(issuesFile(), 'utf8')).version).toBe(3);
      out = '';
      expect(await run()).toBe(0);
      expect(searches()[1]).toBe('sort:updated-desc updated:>=2026-12-10T09:50:00Z');
      expect(out).toContain('Read 1 issue.');
      expect(out).toContain('--all reads every issue again');
    });

    it('reads everything again with --all', async () => {
      await run();
      out = '';
      await run('--all');
      expect(searches()[1]).toBe('sort:updated-desc');
      expect(out).toContain('Read 3 issues.');
    });

    it('reads everything when the comments file was removed, or for another repository', async () => {
      await run();
      fs.rmSync(file());
      await run();
      expect(searches()[1]).toBe('sort:updated-desc');
      await runIssues(['--project', dir, '--repo', 'other/site']);
      expect(searches()[2]).toBe('sort:updated-desc');
      expect(Object.keys(marks()).sort()).toEqual(['acme/site', 'other/site']);
    });

    it('does not move the mark when an issue was left incomplete, and with --check writes nothing', async () => {
      const comments = Array.from({ length: 100 }, (_, i) => ({
        id: `IC_${i}`,
        author: { login: 'ben' },
        body: `c${i}`,
        createdAt: '2026-12-01T11:00:00Z',
        url: `https://github.com/acme/site/issues/12#issuecomment-${i}`,
      }));
      const block = `<!-- canvas-comment ${JSON.stringify({ v: 1, anchor: { kind: 'canvas', x: 1, y: 2 } })} -->`;
      process.env.CANVAS_FAKE_GH_FILE = path.join(dir, 'long.json');
      fs.writeFileSync(
        process.env.CANVAS_FAKE_GH_FILE,
        JSON.stringify([
          {
            number: 12,
            title: 'c',
            body: `Words.\n\n---\n${block}\n`,
            author: { login: 'ana' },
            createdAt: '2026-12-01T10:00:00Z',
            updatedAt: '2026-12-10T10:00:00Z',
            state: 'OPEN',
            url: 'https://github.com/acme/site/issues/12',
            comments,
          },
        ]),
      );
      process.env.CANVAS_FAKE_GH_FAIL_ON = 'view';
      await run();
      expect(out).toContain('may be incomplete');
      expect(JSON.parse(fs.readFileSync(issuesFile(), 'utf8')).since).toBeUndefined();
      delete process.env.CANVAS_FAKE_GH_FAIL_ON;
      await run('--check');
      expect(JSON.parse(fs.readFileSync(issuesFile(), 'utf8')).since).toBeUndefined();
    });
  });

  it('brings back the thread of an issue it was told to forget, and no other that was deleted here', async () => {
    await run();
    fs.writeFileSync(file(), '{"version":1,"threads":{}}\n');
    out = '';
    expect(await run('--forget', '12')).toBe(0);
    expect(out).toContain('Forgot https://github.com/acme/site/issues/12.');
    expect(out).toContain('Threads added: 1.');
    expect(out).toContain('Not added again, since their threads were deleted here: 1.');
    expect(parseComments(fs.readFileSync(file(), 'utf8'))?.map((t) => t.id)).toEqual(['gh-12']);
    // Pulled again, so on the list again, and left alone from then on.
    expect(fs.readFileSync(issuesFile(), 'utf8')).toContain('issues/12"');
    out = '';
    await run();
    expect(out).toContain('Threads added: 0.');
  });

  it('with --check says which issues it would forget, by number or address, and which were not on the list, and writes nothing', async () => {
    await run();
    out = '';
    expect(await run('--forget', 'https://github.com/acme/site/issues/99', '--forget', '#14', '--check')).toBe(0);
    expect(out).toContain('Would forget https://github.com/acme/site/issues/14.');
    expect(out).toContain('nothing to forget: https://github.com/acme/site/issues/99.');
    // --check writes nothing.
    expect(fs.readFileSync(issuesFile(), 'utf8')).toContain('issues/14"');
  });

  it('refuses a --forget that is not an issue, before reading anything', async () => {
    expect(await run('--forget', 'twelve')).toBe(1);
    expect(err).toMatch(/--forget is an issue's number/);
    expect(fs.existsSync(file())).toBe(false);
  });

  it('changes nothing when the list of pulled issues cannot be read', async () => {
    fs.mkdirSync(path.dirname(issuesFile()));
    fs.writeFileSync(issuesFile(), '<<<<<<< HEAD\n');
    expect(await run()).toBe(1);
    expect(err).toMatch(/issues\.json.*nothing was changed/);
    expect(fs.existsSync(file())).toBe(false);
    expect(fs.readFileSync(issuesFile(), 'utf8')).toBe('<<<<<<< HEAD\n');
  });

  it('changes nothing the second time', async () => {
    await run();
    const first = fs.readFileSync(file(), 'utf8');
    out = '';
    await run();
    expect(out).toContain('Threads added: 0. Messages added: 0.');
    expect(fs.readFileSync(file(), 'utf8')).toBe(first);
  });

  it('writes nothing with --check', async () => {
    expect(await run('--check')).toBe(0);
    expect(out).toContain('Threads to add: 2');
    expect(fs.existsSync(file())).toBe(false);
    expect(fs.existsSync(issuesFile())).toBe(false);
  });

  it('leaves a comments file it cannot read alone', async () => {
    fs.mkdirSync(path.dirname(file()));
    fs.writeFileSync(file(), '<<<<<<< HEAD\n');
    expect(await run()).toBe(1);
    expect(err).toMatch(/nothing was changed/);
    expect(fs.readFileSync(file(), 'utf8')).toBe('<<<<<<< HEAD\n');
  });

  it('takes the repository from the origin remote', async () => {
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'git@github.com:acme/site.git']);
    process.env.CANVAS_FAKE_GH_LOG = path.join(dir, 'log');
    expect(await runIssues(['--project', dir, '--check'])).toBe(0);
    expect(fs.readFileSync(process.env.CANVAS_FAKE_GH_LOG, 'utf8')).toContain('"acme/site"');
  });

  it('says what to do with no usable repository', async () => {
    expect(await runIssues(['--project', dir])).toBe(1);
    expect(err).toMatch(/--repo owner\/name/);
    expect(await runIssues(['--project', dir, '--repo', 'nope'])).toBe(1);
  });

  it('gives one plain line when gh is missing, signed out or cannot find the repository', async () => {
    process.env.CANVAS_GH_BIN = path.join(dir, 'no-such-gh');
    expect(await run()).toBe(1);
    expect(err).toMatch(/isn't installed/);
    process.env.CANVAS_GH_BIN = FAKE;
    for (const [fail, said] of [
      ['signed-out', /gh auth login/],
      ['missing-repo', /can't find acme\/site/],
    ] as const) {
      err = '';
      process.env.CANVAS_FAKE_GH_FAIL = fail;
      expect(await run()).toBe(1);
      expect(err.trim().split('\n')).toHaveLength(1);
      expect(err).toMatch(said);
    }
  });

  describe('--push', () => {
    const URL12 = 'https://github.com/acme/site/issues/12';
    const URL14 = 'https://github.com/acme/site/issues/14';
    const posted = () =>
      fs
        .readFileSync(process.env.CANVAS_FAKE_GH_LOG ?? '', 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as string[])
        .filter((a) => a[0] === 'issue' && (a[1] === 'comment' || a[1] === 'close'));

    /** Pulled, then written on here: a reply under the first thread and the second marked complete, as the canvas does. */
    async function pullAndAnswer(): Promise<void> {
      process.env.CANVAS_FAKE_GH_LOG = path.join(dir, 'log');
      await run();
      const threads = parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
      threads[0].messages.push(
        { id: 'm_mine', author: { kind: 'person', name: 'Me' }, body: 'Fixed in the next build.', createdAt: 'x' },
        { id: 'm_claude', author: { kind: 'claude', name: 'Claude' }, body: 'Done.', createdAt: 'x' },
      );
      threads[1].resolved = true;
      fs.writeFileSync(file(), formatComments(threads));
      out = '';
    }

    it('posts what a person wrote under a pulled thread and closes a completed one, once', async () => {
      await pullAndAnswer();
      expect(await run('--push')).toBe(0);
      expect(posted()).toEqual([
        ['issue', 'comment', URL12, '--body', 'Fixed in the next build.'],
        ['issue', 'close', URL14],
      ]);
      expect(out).toContain('Commented on #12');
      expect(out).toContain('Closed #14.');
      expect(out).toContain('Not posted: 1 reply from Claude or the canvas.');
      const threads = parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
      expect(threads[1].issue?.closed).toBe(true);
      expect(fs.readFileSync(issuesFile(), 'utf8')).toContain('"pushed"');
      // Again: nothing is posted twice.
      out = '';
      expect(await run('--push')).toBe(0);
      expect(posted()).toHaveLength(2);
      expect(out).toContain('Nothing to post');
    });

    it('posts nothing without --push, and says what it would with --check', async () => {
      await pullAndAnswer();
      expect(await run()).toBe(0);
      expect(posted()).toEqual([]);
      expect(await run('--push', '--check')).toBe(0);
      expect(posted()).toEqual([]);
      expect(out).toContain('Would comment on #12');
      expect(out).toContain('Would close #14.');
    });

    it('remembers what it posted when a later post fails, and does the rest next time', async () => {
      await pullAndAnswer();
      process.env.CANVAS_FAKE_GH_FAIL_ON = 'close';
      expect(await run('--push')).toBe(1);
      expect(err).toContain('Posted before it stopped: 1 comment, 0 closes.');
      delete process.env.CANVAS_FAKE_GH_FAIL_ON;
      expect(await run('--push')).toBe(0);
      expect(posted().map((a) => a[1])).toEqual(['comment', 'close', 'close']);
    });

    it('never posts to an issue of another repository', async () => {
      await pullAndAnswer();
      const threads = parseComments(fs.readFileSync(file(), 'utf8')) ?? [];
      threads[0].issue = { number: 12, url: 'https://github.com/other/site/issues/12' };
      fs.writeFileSync(file(), formatComments(threads));
      expect(await run('--push', '--check')).toBe(0);
      expect(out).not.toContain('#12');
    });
  });
});
