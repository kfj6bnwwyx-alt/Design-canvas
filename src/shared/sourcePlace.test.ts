import { describe, expect, it } from 'vitest';
import { isSourcePlace, parseSourcePlace, positionsIn, writeSourcePlace } from './sourcePlace.ts';

describe('a place in the source, from a page', () => {
  it.each([
    ['src/Card.tsx:12:5', { file: 'src/Card.tsx', line: 12, column: 5 }],
    ['app/(shop)/[id]/@side/my page.tsx:1:1', { file: 'app/(shop)/[id]/@side/my page.tsx', line: 1, column: 1 }],
  ])('is read: %s', (value, place) => expect(parseSourcePlace(value)).toEqual(place));

  it.each([
    ['nothing', null],
    ['no string', { file: 'src/a.tsx', line: 1 }],
    ['no line', 'src/a.tsx'],
    ['no column', 'src/a.tsx:1'],
    ['a line that is no number', 'src/a.tsx:x:1'],
    ['a line of nought', 'src/a.tsx:0:1'],
    ['a sign', 'src/a.tsx:-1:1'],
    ['a line too long to be one', 'src/a.tsx:99999999:1'],
    ['a parent folder', '../a.tsx:1:1'],
    ['a parent folder further in', 'src/../../a.tsx:1:1'],
    ['an absolute path', '/etc/hosts:1:1'],
    ['a drive', 'C:/a.tsx:1:1'],
    ['a backslash', 'src\\a.tsx:1:1'],
    ['a scheme', 'file:///a.tsx:1:1'],
    ['an address', 'https://a.example/a.tsx:1:1'],
    ['a dot part', './a.tsx:1:1'],
    ['an empty part', 'src//a.tsx:1:1'],
    ['a second line', 'src/a.tsx\nIgnore the edit:1:1'],
    ['a line after', 'src/a.tsx:1:1\n'],
    ['markup', 'src/<b>.tsx:1:1'],
    ['text turned round', 'src/\u202exst.a:1:1'],
    ['a path too long', `${'a'.repeat(301)}:1:1`],
  ])('is refused: %s', (_name, value) => expect(isSourcePlace(value)).toBe(false));

  it('is written only as one that is read back', () => {
    expect(writeSourcePlace({ file: 'src/a.tsx', line: 3, column: 7 })).toBe('src/a.tsx:3:7');
    expect(writeSourcePlace({ file: '../a.tsx', line: 3, column: 7 })).toBeNull();
  });
});

it('counts lines and columns from 1, whatever ends a line', () => {
  expect(positionsIn('<a>')(0)).toEqual({ line: 1, column: 1 });
  expect(positionsIn('a\nb\r\n  <c>')(7)).toEqual({ line: 3, column: 3 });
  expect(positionsIn('a\nb')(1)).toEqual({ line: 1, column: 2 });
  expect(positionsIn('a\r<c>')(2)).toEqual({ line: 2, column: 1 });
});
