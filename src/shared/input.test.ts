import { describe, expect, it } from 'vitest';
import { type KeyLike, matchShortcut, normalizeWheel } from './input.ts';

const key = (key: string, code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key,
  code,
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...mods,
});

describe('matchShortcut', () => {
  it('maps Figma-style keys', () => {
    expect(matchShortcut(key('v', 'KeyV'))).toBe('tool-inspect');
    expect(matchShortcut(key('H', 'KeyH'))).toBe('tool-hand');
    expect(matchShortcut(key(')', 'Digit0', { shiftKey: true }))).toBe('zoom-100');
    expect(matchShortcut(key('!', 'Digit1', { shiftKey: true }))).toBe('zoom-fit');
    expect(matchShortcut(key('@', 'Digit2', { shiftKey: true }))).toBe('zoom-selection');
    expect(matchShortcut(key('=', 'Equal', { metaKey: true }))).toBe('zoom-in');
    expect(matchShortcut(key('-', 'Minus', { ctrlKey: true }))).toBe('zoom-out');
    expect(matchShortcut(key('\\', 'Backslash', { metaKey: true }))).toBe('toggle-ui');
    expect(matchShortcut(key('Enter', 'Enter', { shiftKey: true }))).toBe('select-parent');
    expect(matchShortcut(key('Enter', 'Enter'))).toBe('select-child');
    expect(matchShortcut(key('?', 'Slash', { shiftKey: true }))).toBe('help');
    expect(matchShortcut(key('f', 'KeyF'))).toBe('add-frame');
    expect(matchShortcut(key('n', 'KeyN'))).toBe('add-note');
    expect(matchShortcut(key('N', 'KeyN', { shiftKey: true }))).toBe('add-doc');
    expect(matchShortcut(key('l', 'KeyL'))).toBe('tool-connect');
    expect(matchShortcut(key('Backspace', 'Backspace'))).toBe('delete');
    expect(matchShortcut(key('†', 'KeyT', { ctrlKey: true, altKey: true }))).toBe('tidy-up');
    // Layouts (and synthetic events) that report only the character
    expect(matchShortcut(key('?', ''))).toBe('help');
    expect(matchShortcut(key('\\', '', { metaKey: true }))).toBe('toggle-ui');
  });
  it('leaves other keys alone', () => {
    expect(matchShortcut(key('c', 'KeyC', { metaKey: true }))).toBeNull();
    expect(matchShortcut(key('v', 'KeyV', { altKey: true }))).toBeNull();
    expect(matchShortcut(key('a', 'KeyA'))).toBeNull();
  });
});

describe('normalizeWheel', () => {
  const base = { deltaX: 0, deltaY: 0, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false };
  it('turns Shift + vertical wheel sideways', () => {
    expect(normalizeWheel({ ...base, deltaY: 100, shiftKey: true })).toEqual({ dx: 100, dy: 0, zoom: false });
  });
  it('converts line deltas to px and flags pinch as zoom', () => {
    expect(normalizeWheel({ ...base, deltaY: 3, deltaMode: 1, ctrlKey: true })).toEqual({ dx: 0, dy: 48, zoom: true });
  });
});
