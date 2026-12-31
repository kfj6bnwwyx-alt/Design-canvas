import { expect, test } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { outdatedSprings } from './springDevices.ts';

const frame = (id: string, device: string): FrameModel => ({ id, path: '/', device, x: 0, y: 0 });

test('a screen still on the device its size was animated for keeps that size', () => {
  expect(outdatedSprings([frame('a', 'Desktop')], new Map([['a', 'Desktop']]))).toEqual([]);
});

test('a screen whose device was put back loses the size animated for the other one', () => {
  const frames = [frame('a', 'Mobile'), frame('b', 'Desktop'), frame('c', 'Tablet')];
  const heading = new Map([
    ['a', 'Desktop'],
    ['b', 'Desktop'],
  ]);
  expect(outdatedSprings(frames, heading)).toEqual(['a']);
});

test('a screen off the board is left to be forgotten', () => {
  expect(outdatedSprings([], new Map([['a', 'Desktop']]))).toEqual([]);
});
