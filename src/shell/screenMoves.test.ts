import { expect, it } from 'vitest';
import { moveOf } from './screenMoves.ts';

it('loads another document for a path that differs, with or without a hash', () => {
  expect(moveOf('/', '/orders')).toBe('load');
  expect(moveOf('/orders', '/orders?x=1')).toBe('load');
  expect(moveOf('/#/orders', '/orders')).toBe('load');
  expect(moveOf('/#/orders', '/settings#/orders')).toBe('load');
  expect(moveOf(undefined, '/#/orders')).toBe('load');
});

it('stays in the document when only the hash changes: no new page says hello', () => {
  expect(moveOf('/', '/#/orders')).toBe('within');
  expect(moveOf('/#/orders', '/#/orders/3')).toBe('within');
  expect(moveOf('/orders#top', '/orders#bottom')).toBe('within');
});

it('has to ask the page to reload when the address is the same and has a hash, which loads nothing', () => {
  expect(moveOf('/#/orders', '/#/orders')).toBe('reload');
  expect(moveOf('/orders#top', '/orders#top')).toBe('reload');
});

it('loads the page again for the same address with no hash', () => {
  expect(moveOf('/orders', '/orders')).toBe('load');
});
