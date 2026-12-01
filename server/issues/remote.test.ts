import { describe, expect, it } from 'vitest';
import { parseGithubRemote, parseSlug } from './remote.ts';

describe('parseGithubRemote', () => {
  it('reads the https and ssh forms of a github.com remote', () => {
    for (const url of [
      'https://github.com/acme/site',
      'https://github.com/acme/site.git',
      'https://github.com/acme/site.git\n',
      'https://github.com/acme/site/',
      'https://x-access-token:abc@github.com/acme/site.git',
      'git@github.com:acme/site.git',
      'git@github.com:acme/site',
      'ssh://git@github.com/acme/site.git',
      'ssh://git@github.com:22/acme/site',
    ])
      expect(parseGithubRemote(url)).toBe('acme/site');
  });

  it('keeps dots in a name', () => {
    expect(parseGithubRemote('git@github.com:acme/site.js.git')).toBe('acme/site.js');
  });

  it('is null for anything else', () => {
    for (const url of [
      '',
      'https://gitlab.com/acme/site.git',
      'https://github.com.evil.example/acme/site',
      'https://evil.example/github.com/acme/site',
      'git@bitbucket.org:acme/site.git',
      'https://github.com/acme',
      '/Users/me/repo',
    ])
      expect(parseGithubRemote(url)).toBeNull();
  });
});

describe('parseSlug', () => {
  it('accepts owner/name only', () => {
    expect(parseSlug(' acme/site ')).toBe('acme/site');
    expect(parseSlug('acme')).toBeNull();
    expect(parseSlug('https://github.com/acme/site')).toBeNull();
    expect(parseSlug('a/b/c')).toBeNull();
  });
});
