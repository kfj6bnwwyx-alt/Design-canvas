import { describe, expect, it } from 'vitest';
import { nextRadio, tabStop } from './radioArrows.ts';

const items = [{ value: 'a' }, { value: 'b' }, { value: 'c', disabled: true }];

describe('nextRadio', () => {
  it('moves to the next with Right or Down and the previous with Left or Up', () => {
    expect(nextRadio(items, 'a', 'ArrowRight')).toBe('b');
    expect(nextRadio(items, 'a', 'ArrowDown')).toBe('b');
    expect(nextRadio(items, 'b', 'ArrowLeft')).toBe('a');
    expect(nextRadio(items, 'b', 'ArrowUp')).toBe('a');
  });
  it('wraps, and skips a disabled radio', () => {
    expect(nextRadio(items, 'b', 'ArrowRight')).toBe('a');
    expect(nextRadio(items, 'a', 'ArrowLeft')).toBe('b');
  });
  it('wraps backwards over the start', () => {
    const all = [{ value: 1 }, { value: 2 }, { value: 3 }];
    expect(nextRadio(all, 1, 'ArrowLeft')).toBe(3);
    expect(nextRadio(all, 3, 'ArrowRight')).toBe(1);
  });
  it('answers null for other keys, an unknown current, or a lone radio', () => {
    expect(nextRadio(items, 'a', 'Enter')).toBeNull();
    expect(nextRadio(items, 'z', 'ArrowRight')).toBeNull();
    expect(nextRadio([{ value: 'a' }], 'a', 'ArrowRight')).toBeNull();
    expect(nextRadio([{ value: 'a' }, { value: 'b', disabled: true }], 'a', 'ArrowRight')).toBeNull();
  });
});

describe('tabStop', () => {
  it('is the checked radio', () => expect(tabStop(items, 'b')).toBe('b'));
  it('is the first usable one when the checked one is disabled or unknown', () => {
    expect(tabStop(items, 'c')).toBe('a');
    expect(tabStop(items, 'z')).toBe('a');
  });
  it('is null when none can be chosen', () => expect(tabStop([{ value: 1, disabled: true }], 1)).toBeNull());
});
