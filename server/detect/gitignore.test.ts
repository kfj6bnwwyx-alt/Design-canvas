import { describe, expect, it } from 'vitest';
import { gitIgnores } from './gitignore.ts';

describe('gitIgnores', () => {
  const ignores = gitIgnores(
    [
      '# a comment',
      '',
      'node_modules',
      '/public/assets/',
      'generated/',
      '*.min.css',
      'docs/**/api',
      '!keep.min.css',
    ].join('\n'),
  );

  it('matches a name at any depth, and a path from the root', () => {
    expect(ignores('a/node_modules/x.js')).toBe(true);
    expect(ignores('public/assets/app.css')).toBe(true);
    expect(ignores('site/public/assets/app.css')).toBe(false);
    expect(ignores('src/generated/types.ts')).toBe(true);
    expect(ignores('docs/a/b/api/x.html')).toBe(true);
    expect(ignores('docs/api')).toBe(true);
    expect(ignores('src/app.css')).toBe(false);
  });

  it('takes a trailing slash as folders only', () => {
    expect(ignores('generated')).toBe(false);
    expect(ignores('generated', true)).toBe(true);
  });

  it('lets a later rule take a file back, but not one in an ignored folder', () => {
    expect(ignores('a.min.css')).toBe(true);
    expect(ignores('keep.min.css')).toBe(false);
    expect(ignores('public/assets/keep.min.css')).toBe(true);
  });

  it('skips a pattern written to be slow', () => {
    expect(gitIgnores('*a*a*a*a*a*a*a*a*b')(`${'a'.repeat(200)}`)).toBe(false);
  });
});
