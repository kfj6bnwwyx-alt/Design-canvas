import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseComments } from '../comments/format.ts';
import { runIssues } from './index.ts';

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
  for (const k of ['CANVAS_GH_BIN', 'CANVAS_FAKE_GH_FAIL', 'CANVAS_FAKE_GH_LOG', 'CANVAS_FAKE_GH_FILE'])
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
    expect(out).toMatch(/as many as it reads at once \(1000\)/);
  });

  const issuesFile = () => path.join(dir, '.canvas', 'issues.json');

  it('remembers the issues it pulled, one to a line, and adds none again that was deleted here', async () => {
    await run();
    expect(fs.readFileSync(issuesFile(), 'utf8')).toBe(
      '{\n  "version": 1,\n  "pulled": [\n    "https://github.com/acme/site/issues/12",\n    "https://github.com/acme/site/issues/14"\n  ]\n}\n',
    );
    fs.writeFileSync(file(), '{"version":1,"threads":{}}\n');
    out = '';
    expect(await run()).toBe(0);
    expect(out).toContain('Threads added: 0.');
    expect(out).toContain('Not added again, since their threads were deleted here: 2.');
    expect(parseComments(fs.readFileSync(file(), 'utf8'))).toEqual([]);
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
});
