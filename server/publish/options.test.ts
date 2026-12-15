import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { parsePublishArgs } from './options.ts';

const project = path.join(os.tmpdir(), 'my-site');

it('reads the options, defaulting the title to the project folder’s name', () => {
  expect(parsePublishArgs(['--out', '/srv/board', '--project', project, '--site', 'https://me.github.io/app'])).toEqual(
    {
      options: {
        out: '/srv/board',
        project,
        site: 'https://me.github.io/app',
        title: 'my-site',
        withoutHidden: false,
        unsentEdits: false,
        yes: false,
      },
    },
  );
  const issues = parsePublishArgs(['--out', '/srv/board', '--issues', 'me/app', '--title', 'Checkout', '--yes']);
  expect(issues).toMatchObject({ options: { issues: 'https://github.com/me/app', title: 'Checkout', yes: true } });
});

it('leaves out what is hidden from Claude when asked', () => {
  expect(parsePublishArgs(['--out', '/srv/board', '--without-hidden'])).toMatchObject({
    options: { withoutHidden: true },
  });
});

it('shows the unsent edits when asked', () => {
  expect(parsePublishArgs(['--out', '/srv/board', '--unsent-edits'])).toMatchObject({
    options: { unsentEdits: true },
  });
});

it('says what’s wrong', () => {
  expect(parsePublishArgs([])).toEqual({ error: expect.stringContaining('--out') });
  expect(parsePublishArgs(['--out', '/'])).toEqual({ error: expect.stringContaining('top of the disk') });
  expect(parsePublishArgs(['--out', '/srv/b', '--site', 'ftp://x'])).toEqual({
    error: expect.stringContaining('--site'),
  });
  expect(parsePublishArgs(['--out', '/srv/b', '--target', 'nope'])).toEqual({
    error: expect.stringContaining('--target'),
  });
  expect(parsePublishArgs(['--out', '/srv/b', '--issues', 'x'])).toEqual({
    error: expect.stringContaining('--issues'),
  });
  expect(parsePublishArgs(['--out', '/srv/b', '--bogus'])).toEqual({ error: expect.stringContaining('bogus') });
  expect(parsePublishArgs(['--help'])).toEqual({ help: true });
});

it('refuses a --site only your own machine or network reaches, since every viewer’s browser would show its own', () => {
  for (const site of [
    'http://localhost:5173',
    'http://127.0.0.1:8080/app',
    'http://[::1]/',
    'http://app.localhost',
    'http://192.168.1.20/',
  ])
    expect(parsePublishArgs(['--out', '/srv/b', '--site', site])).toEqual({
      error: expect.stringMatching(/--site.*--target/s),
    });
});

it('never repeats a password it was given, and refuses one in --site, which everyone sees', () => {
  const withPassword = parsePublishArgs(['--out', '/srv/b', '--site', 'https://ana:s3cret@me.github.io/app']);
  expect(withPassword).toEqual({ error: expect.stringContaining('--site') });
  expect(JSON.stringify(withPassword)).not.toContain('s3cret');
  for (const bad of ['ftp://ana:s3cret@x', 'nope://ana:s3cret@']) {
    expect(JSON.stringify(parsePublishArgs(['--out', '/srv/b', '--site', bad]))).not.toContain('s3cret');
    expect(JSON.stringify(parsePublishArgs(['--out', '/srv/b', '--target', bad]))).not.toContain('s3cret');
  }
});

it('takes a --target with a password, for a dev server behind one', () => {
  expect(parsePublishArgs(['--out', '/srv/b', '--target', 'http://ana:s3cret@localhost:5173'])).toMatchObject({
    options: { target: 'http://ana:s3cret@localhost:5173/' },
  });
});

it('says which option it does not know, in a line, rather than throwing from inside Node', () => {
  expect(parsePublishArgs(['--out', '/srv/board', '--nope'])).toEqual({ error: 'Unknown option --nope.' });
  expect(parsePublishArgs(['--out'])).toEqual({ error: '--out needs a value.' });
});
