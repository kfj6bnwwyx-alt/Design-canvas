import { describe, expect, it } from 'vitest';
import type { OutlineEntry } from './outline.ts';
import { settleStep, startAt, stepBy, stepsOf, stillAt } from './steps.ts';

const entries: OutlineEntry[] = [
  { kind: 'screen', id: 'a', label: 'Home', detail: 'Laptop · /' },
  { kind: 'heading', id: 'h1', label: 'Checkout' },
  { kind: 'screen', id: 'b', label: 'Cart' },
  { kind: 'note', id: 'n', label: 'Ask about tax' },
  { kind: 'draft', id: 'c', label: 'Pay' },
  { kind: 'doc', id: 'd', label: 'Brief' },
];

describe('stepsOf', () => {
  it('keeps screens and drafts in order, under the heading before them', () => {
    expect(stepsOf(entries)).toEqual([
      { id: 'a', label: 'Home', detail: 'Laptop · /', group: null },
      { id: 'b', label: 'Cart', group: 'Checkout' },
      { id: 'c', label: 'Pay', group: 'Checkout' },
    ]);
  });
});

describe('startAt', () => {
  it('starts at the selected screen, else the first, else nowhere', () => {
    const steps = stepsOf(entries);
    expect(startAt(steps, 'c')).toBe('c');
    expect(startAt(steps, 'n')).toBe('a');
    expect(startAt(steps, null)).toBe('a');
    expect(startAt([], null)).toBeNull();
  });
});

describe('stepBy', () => {
  it('stops at either end', () => {
    const steps = stepsOf(entries);
    expect(stepBy(steps, 'a', 1)).toBe('b');
    expect(stepBy(steps, 'a', -1)).toBe('a');
    expect(stepBy(steps, 'c', 1)).toBe('c');
  });

  it('leaves an id that is not a step as it is', () => {
    const steps = stepsOf(entries);
    expect(stepBy(steps, 'gone', 1)).toBe('gone');
    expect(stepBy(steps, 'gone', -1)).toBe('gone');
  });
});

describe('stillAt', () => {
  it('shows what took the place of a screen that left', () => {
    const steps = stepsOf(entries);
    expect(stillAt(steps, 'b', 0)).toBe('b');
    expect(stillAt(steps, 'gone', 1)).toBe('b');
    expect(stillAt(steps, 'gone', 9)).toBe('c');
    expect(stillAt([], 'gone', 0)).toBeNull();
  });
});

describe('settleStep', () => {
  const steps = stepsOf(entries);

  it('remembers where the shown screen is', () => {
    expect(settleStep(steps, 'c', 0)).toEqual({ id: 'c', index: 2 });
    expect(settleStep(steps, 'gone', 1)).toEqual({ id: 'b', index: 1 });
  });

  it('keeps the last index found when there is nothing to show', () => {
    expect(settleStep([], 'gone', 1)).toEqual({ id: null, index: 1 });
  });
});
