import { expect, it } from 'vitest';
import { readNth } from './childPlaces.ts';

it.each([
  ['3', 0, 3],
  [' +3 ', 0, 3],
  ['odd', 2, 1],
  ['EVEN', 2, 0],
  ['n', 1, 0],
  ['-n+3', -1, 3],
  ['+2n', 2, 0],
  ['2n + 1', 2, 1],
  ['3N- 2', 3, -2],
])('reads %s as CSS does', (text, every, from) => {
  expect(readNth(text)).toEqual({ every, from });
});

it.each(['', 'n2', '2 n', '+ 2n', '2n+-1', '2n1', '- 3', 'n n', '1.5'])(
  'reads no place in %j, as CSS doesn’t',
  (text) => {
    expect(readNth(text)).toBeNull();
  },
);
