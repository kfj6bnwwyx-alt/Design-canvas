import { describe, expect, it } from 'vitest';
import { localPaths, noticesMissing, packProblems, REQUIRED } from './packList.ts';

const whole = [...REQUIRED, 'dist/shell/assets/index-a.js', 'dist/viewer/assets/index-b.js'];

describe('packProblems', () => {
  it('has nothing to say of a whole package', () => {
    expect(packProblems(whole)).toEqual([]);
  });

  it('names a built file that is missing', () => {
    expect(packProblems(whole.filter((f) => f !== 'dist/inspector-view.js'))).toEqual([
      'missing: dist/inspector-view.js',
    ]);
  });

  it('wants what the shell and the viewer load', () => {
    expect(packProblems(REQUIRED)).toEqual(['missing: dist/shell/assets/*.js', 'missing: dist/viewer/assets/*.js']);
  });

  it('names what has no business in it', () => {
    expect(packProblems([...whole, 'server/cli.ts', 'dist/.canvas/board.json', '.env'])).toEqual([
      'should not be there: server/cli.ts',
      'should not be there: dist/.canvas/board.json',
      'should not be there: .env',
    ]);
  });
});

describe('noticesMissing', () => {
  const pkg = (name: string, version: string) => ({ name, version });
  const text = `${'-'.repeat(72)}\nreact 19.3.1\n\nMIT\n`;

  it('names each bundled package the notices have no section for, by name and version', () => {
    expect(noticesMissing(text, [pkg('react', '19.3.1')])).toEqual([]);
    expect(noticesMissing(text, [pkg('react', '19.3'), pkg('zod', '4.0.0')])).toEqual(['react 19.3', 'zod 4.0.0']);
  });
});

describe('localPaths', () => {
  const files = [
    { name: 'dist/a.js', text: 'from "/build/me/canvas/server/x.ts"' },
    { name: 'dist/b.js', text: 'nothing of it' },
  ];

  it('names each file that holds a folder of the machine that packed it', () => {
    expect(localPaths(files, ['/build/me'])).toEqual(['dist/a.js holds /build/me']);
    expect(localPaths(files, ['/home/other', '/'])).toEqual([]);
  });
});
