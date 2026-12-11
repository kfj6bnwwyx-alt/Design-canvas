import { expect, test } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { screenTabIndex, tabStopScreen } from './screenTabStop.ts';

test('the screen the selection is in is the Tab stop: itself, or an element in it', () => {
  expect(tabStopScreen({ kind: 'frame', id: 'a' })).toBe('a');
  expect(tabStopScreen({ kind: 'element', frameId: 'b', el: {} as ElementSnapshot })).toBe('b');
});

test('with nothing selected, or a note, no screen is one, so Tab reaches the toolbar', () => {
  expect(tabStopScreen(null)).toBeNull();
  expect(tabStopScreen({ kind: 'note', id: 'a' })).toBeNull();
});

test('a screen out of the Tab order can still be given the focus', () => {
  expect(screenTabIndex(true)).toBe(0);
  expect(screenTabIndex(false)).toBe(-1);
});
