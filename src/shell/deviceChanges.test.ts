import { expect, test } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { deviceChanges } from './deviceChanges.ts';

const frame = (id: string, device: string): FrameModel => ({ id, path: '/', device, x: 0, y: 0 });

test('a screen seen for the first time is no change', () => {
  const seen = new Map<string, string>();
  expect(deviceChanges(seen, [frame('a', 'Mobile')])).toEqual([]);
  expect(seen.get('a')).toBe('Mobile');
});

test('a device switched, and switched back, is a change each time', () => {
  const seen = new Map([['a', 'Mobile']]);
  expect(deviceChanges(seen, [frame('a', 'Desktop'), frame('b', 'Mobile')]).map((f) => f.id)).toEqual(['a']);
  expect(deviceChanges(seen, [frame('a', 'Desktop'), frame('b', 'Mobile')])).toEqual([]);
  expect(deviceChanges(seen, [frame('a', 'Mobile'), frame('b', 'Mobile')]).map((f) => f.id)).toEqual(['a']);
});

test('a screen that left and came back with another device is no change', () => {
  const seen = new Map([['a', 'Mobile']]);
  deviceChanges(seen, []);
  expect(deviceChanges(seen, [frame('a', 'Desktop')])).toEqual([]);
});
