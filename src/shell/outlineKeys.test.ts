import { describe, expect, it } from 'vitest';
import { clampedTo, focusAfterPlacing, isTypedCharacter, movedBy } from './outlineKeys.ts';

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

describe('focusAfterPlacing', () => {
  const target = (log: string[], name: string) => ({ focus: () => log.push(name) });

  it('moves the focus at once, before the button pressed goes with its document', () => {
    // Waiting a frame left it nowhere in between, and an Escape then went to the board instead of the outline.
    const log: string[] = [];
    const frames: (() => void)[] = [];
    focusAfterPlacing({ list: () => target(log, 'list'), field: target(log, 'filter'), focused: () => null }, (f) =>
      frames.push(f),
    );
    expect(log).toEqual(['list']);
    expect(frames).toHaveLength(0);
  });

  it('with no list yet, holds the focus in the filter, then moves to the list once the document has joined it', () => {
    const log: string[] = [];
    const frames: (() => void)[] = [];
    const field = target(log, 'filter');
    let list: ReturnType<typeof target> | null = null;
    focusAfterPlacing({ list: () => list, field, focused: () => field }, (f) => frames.push(f));
    expect(log).toEqual(['filter']);
    list = target(log, 'list');
    for (const f of frames) f();
    expect(log).toEqual(['filter', 'list']);
  });

  it('leaves the focus where the person has put it by then', () => {
    const log: string[] = [];
    const frames: (() => void)[] = [];
    const field = target(log, 'filter');
    focusAfterPlacing({ list: () => null, field, focused: () => null }, (f) => frames.push(f));
    for (const f of frames) f();
    expect(log).toEqual(['filter']);
  });
});
