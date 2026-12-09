import { describe, expect, it } from 'vitest';
import { clampedTo, isTypedCharacter, movedBy } from './outlineKeys.ts';

describe('movedBy', () => {
  it('steps and stops at the ends', () => {
    expect(movedBy('ArrowDown', 0, 3)).toBe(1);
    expect(movedBy('ArrowDown', 2, 3)).toBe(2);
    expect(movedBy('ArrowUp', 0, 3)).toBe(0);
    expect(movedBy('ArrowUp', 2, 3)).toBe(1);
  });

  it('jumps to the ends and by pages', () => {
    expect(movedBy('Home', 2, 20)).toBe(0);
    expect(movedBy('End', 2, 20)).toBe(19);
    expect(movedBy('PageDown', 2, 20)).toBe(10);
    expect(movedBy('PageUp', 5, 20)).toBe(0);
  });

  it('ignores other keys and an empty list', () => {
    expect(movedBy('a', 0, 3)).toBeNull();
    expect(movedBy('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('clampedTo', () => {
  it('keeps the cursor on the list', () => {
    expect(clampedTo(5, 3)).toBe(2);
    expect(clampedTo(1, 3)).toBe(1);
    expect(clampedTo(0, 0)).toBe(0);
  });
});

describe('isTypedCharacter', () => {
  const key = (k: string, mods: object = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, ...mods });

  it('is a character on its own', () => {
    expect(isTypedCharacter(key('v'))).toBe(true);
    expect(isTypedCharacter(key('V', { shiftKey: true }))).toBe(true);
  });

  it('is not a named key or a shortcut', () => {
    expect(isTypedCharacter(key('Enter'))).toBe(false);
    expect(isTypedCharacter(key('z', { metaKey: true }))).toBe(false);
  });
});
