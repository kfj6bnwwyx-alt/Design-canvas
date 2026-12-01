import { describe, expect, it } from 'vitest';
import { githubRepository, issuesFromFlag } from './remote.ts';

describe('githubRepository', () => {
  it('reads https and ssh remotes on GitHub', () => {
    expect(githubRepository('https://github.com/someone/site.git\n')).toBe('https://github.com/someone/site');
    expect(githubRepository('git@github.com:someone/site.git')).toBe('https://github.com/someone/site');
    expect(githubRepository('ssh://git@github.com/someone/site')).toBe('https://github.com/someone/site');
  });

  it('keeps only owner and name, so a token in the remote goes no further', () => {
    expect(githubRepository('https://x-access-token:secret@github.com/someone/site.git')).toBe(
      'https://github.com/someone/site',
    );
  });

  it('gives null for anything not a repository on GitHub', () => {
    expect(githubRepository('https://gitlab.com/someone/site.git')).toBeNull();
    expect(githubRepository('git@gitlab.com:someone/site.git')).toBeNull();
    expect(githubRepository('https://github.com/someone')).toBeNull();
    expect(githubRepository('/some/folder')).toBeNull();
  });
});

it('reads --issues as owner/name only', () => {
  expect(issuesFromFlag('someone/site')).toBe('https://github.com/someone/site');
  expect(issuesFromFlag('someone')).toBeNull();
  expect(issuesFromFlag('a/b/c')).toBeNull();
  expect(issuesFromFlag('someone/..')).toBeNull();
});
