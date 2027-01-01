import { expect, it } from 'vitest';
import { eventFrames } from './eventFrames.ts';

const heard = (...pieces: string[]) => {
  const got: [string, string][] = [];
  const take = eventFrames((event, data) => got.push([event, data]));
  for (const piece of pieces) take(piece);
  return got;
};

it('hands on each event once it is whole, wherever the pieces end', () => {
  const sent = ': connected\n\nevent: agent\ndata: {"text":"a\\nb"}\n\nevent: edits\ndata: []\n\n';
  const whole = [
    ['agent', '{"text":"a\\nb"}'],
    ['edits', '[]'],
  ];
  expect(heard(sent)).toEqual(whole);
  expect(heard(...sent)).toEqual(whole);
  expect(heard(sent.slice(0, -1))).toEqual(whole.slice(0, 1));
});
