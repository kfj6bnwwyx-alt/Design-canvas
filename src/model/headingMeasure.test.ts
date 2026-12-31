import { expect, it, vi } from 'vitest';
import { LETTER, lineEm, measureWith } from './headingMeasure.ts';

it('is an estimate until something can measure, and measures each text once', () => {
  expect(lineEm('Orders')).toBeCloseTo(6 * LETTER);
  const measure = vi.fn((text: string) => (text === 'Unknown' ? null : 4));
  measureWith(measure);
  expect(lineEm('Checkout')).toBe(4);
  expect(lineEm('Checkout')).toBe(4);
  expect(measure).toHaveBeenCalledOnce();
  expect(measure).toHaveBeenCalledWith('Checkout', 'text');
  expect(lineEm('Unknown')).toBeCloseTo(7 * LETTER);
});
