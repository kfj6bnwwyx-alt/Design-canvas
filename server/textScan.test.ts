import { expect, it } from 'vitest';
import { declared } from './detect/declared.ts';
import { cssMarks, lastOf, nextOf, unimportant } from './textScan.ts';

const marks = (css: string, lines = true) => Array.from(cssMarks(css, 0, lines), (m) => `${m.char}${m.index}`);

it('finds the next mark from each place, also going back', () => {
  const next = nextOf('a;b;c', /;/g);
  expect([next(0), next(1), next(2), next(4), next(0)]).toEqual([1, 1, 3, 5, 1]);
});

it('finds the last mark before each place', () => {
  const last = lastOf('<a <b', '<');
  expect([last(0), last(2), last(3), last(4)]).toEqual([0, 0, 3, 3]);
});

it('gives a stylesheet’s braces, but none in a comment or a string', () => {
  expect(marks("a{b:\"}\";/* } */c:'\\'}'}")).toEqual(['{1', ';7', '}22']);
  expect(marks('{/* }')).toEqual(['{0']);
});

it('takes a quote that never closes for no string, and one after it for its own', () => {
  expect(marks('{"a}\n"b;"}')).toEqual(['{0', '}3', '}9']);
  expect(marks('{"}\n"', false)).toEqual(['{0']);
  expect(marks('{"}', false)).toEqual(['{0', '}2']);
});

it('takes `!important` off the end alone', () => {
  expect(['1px !important', '1px  !IMPORTANT ', '1px', '!important a'].map(unimportant)).toEqual([
    '1px',
    '1px',
    '1px',
    '!important a',
  ]);
});

it('finds each variable declared with a value', () => {
  const src = 'const a = 1; let b; var c: T = 2';
  expect(Array.from(declared(src, /[=;]/g))).toEqual([
    { name: 'a', equals: 8 },
    { name: 'c', equals: 29 },
  ]);
});
