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

  it('says nothing more is ignored once the paths have had their share, and tells of it', () => {
    let ranOut = 0;
    const rules = Array.from({ length: 499 }, (_, i) => `${'*a?'.repeat(4)}${'a'.repeat(170)}${i}`);
    const asked = gitIgnores(['gen/', ...rules].join('\n'), () => ranOut++);
    expect([asked('gen/a.css'), ranOut]).toEqual([true, 0]);
    const long = `${'a'.repeat(200)}/`.repeat(4);
    for (let i = 0; i < 1000 && !ranOut; i++) asked(`f${i}/${long}`);
    expect([asked('gen2/a.css'), asked('src/a.css'), ranOut]).toEqual([false, false, 3]);
  });

  it('has room for a large project under a long file', () => {
    let ranOut = 0;
    const rules = Array.from({ length: 500 }, (_, i) => (i % 2 ? `folder${i}/` : `*.ext${i}`)).join('\n');
    const asked = gitIgnores(rules, () => ranOut++);
    for (let i = 0; i < 5000; i++) asked(`src/features/area${i % 90}/components/Widget${i}.tsx`);
    expect([asked('src/a.ext4'), asked('src/folder3/a.ts'), ranOut]).toEqual([true, true, 0]);
  });
});
