import { describe, expect, it } from 'vitest';
import { packProblems, REQUIRED } from './packList.ts';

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
