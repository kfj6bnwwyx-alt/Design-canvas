import { describe, expect, it } from 'vitest';
import { failsEverywhere, ghProblem, listArgs, viewArgs } from './gh.ts';
import { ghArgsFor } from './pushPlan.ts';

const fail = (stderr: string, code: number | null = 1) => ({ code, stdout: '', stderr });

// It is started in the home folder, where it can't tell the repository by the folder.
it('is always told which repository, or the whole address of an issue', () => {
  const issue = 'https://github.com/a/b/issues/1';
  expect(listArgs('a/b')).toEqual(expect.arrayContaining(['--repo', 'a/b']));
  expect(viewArgs(issue)).toContain(issue);
  expect(ghArgsFor({ kind: 'close', key: 'k', thread: 't', issue })).toContain(issue);
  expect(ghArgsFor({ kind: 'comment', key: 'k', thread: 't', issue, body: 'hi' })).toContain(issue);
});

describe('ghProblem', () => {
  it('is null when gh worked', () => {
    expect(ghProblem({ code: 0, stdout: '[]', stderr: '' }, 'a/b')).toBeNull();
  });

  it('says what to do when gh is missing, signed out, or cannot find the repository', () => {
    expect(ghProblem(fail('spawn gh ENOENT', null), 'a/b')).toMatch(/isn't installed.*cli\.github\.com/);
    expect(ghProblem(fail('To get started with GitHub CLI, please run:  gh auth login'), 'a/b')).toMatch(
      /gh auth login/,
    );
    expect(ghProblem(fail("GraphQL: Could not resolve to a Repository with the name 'a/b'."), 'a/b')).toMatch(
      /can't find a\/b/,
    );
  });

  // The wording of each is what gh 2.105 printed for a real repository, a refused token, no network, and issues turned off.
  it('says so for a refused token, no network, issues turned off, a rate limit and a command that ran too long', () => {
    expect(ghProblem(fail('HTTP 401: Bad credentials (https://api.github.com/graphql)'), 'a/b')).toMatch(
      /gh auth login/,
    );
    // With --search, a refused token comes from the search API, worded differently from the GraphQL one.
    expect(
      ghProblem(
        fail('non-200 OK status code: 401 Unauthorized body: "{ \\"message\\": \\"Bad credentials\\" }"'),
        'a/b',
      ),
    ).toMatch(/gh auth login/);
    expect(ghProblem(fail('error connecting to api.github.com\ncheck your internet connection'), 'a/b')).toMatch(
      /reach GitHub.*internet connection/,
    );
    expect(ghProblem(fail("the 'a/b' repository has disabled issues"), 'a/b')).toMatch(
      /a\/b has issues turned off, so there are no comments to pull/,
    );
    expect(ghProblem(fail('GraphQL: API rate limit already exceeded for user ID 1.'), 'a/b')).toMatch(
      /rate limit.*Wait a few minutes/,
    );
    expect(ghProblem(fail('HTTP 403: You have exceeded a secondary rate limit.'), 'a/b')).toMatch(/rate limit/);
    expect(ghProblem({ code: null, signal: 'SIGTERM', stdout: '', stderr: '' }, 'a/b')).toMatch(/took too long/);
  });

  it('passes on the first line of anything else', () => {
    expect(ghProblem(fail('\nboom\nmore'), 'a/b')).toBe('gh failed: boom');
    expect(ghProblem(fail(''), 'a/b')).toBe('gh failed.');
  });
});

describe('viewArgs', () => {
  it('names the issue by its address and asks for its comments', () => {
    expect(viewArgs('https://github.com/a/b/issues/3')).toEqual([
      'issue',
      'view',
      'https://github.com/a/b/issues/3',
      '--json',
      'comments',
    ]);
  });
});

describe('failsEverywhere', () => {
  it('is true for what every issue would meet, and false for one issue being gone', () => {
    expect(failsEverywhere({ code: 0, stdout: '', stderr: '' })).toBe(false);
    expect(failsEverywhere(fail('', null))).toBe(true);
    expect(failsEverywhere(fail('gh: API rate limit exceeded for user'))).toBe(true);
    expect(failsEverywhere(fail('To get started with GitHub CLI, please run:  gh auth login'))).toBe(true);
    expect(failsEverywhere(fail('error connecting to api.github.com'))).toBe(true);
    expect(failsEverywhere(fail('GraphQL: Could not resolve to an issue or pull request with the number of 3.'))).toBe(
      false,
    );
  });
});
