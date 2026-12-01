import { describe, expect, it } from 'vitest';
import { ghProblem } from './gh.ts';

const fail = (stderr: string, code: number | null = 1) => ({ code, stdout: '', stderr });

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

  it('passes on the first line of anything else', () => {
    expect(ghProblem(fail('\nboom\nmore'), 'a/b')).toBe('gh failed: boom');
    expect(ghProblem(fail(''), 'a/b')).toBe('gh failed.');
  });
});
