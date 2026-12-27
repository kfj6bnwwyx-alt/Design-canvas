import { describe, expect, it } from 'vitest';
import { boardKeyRuns, keyOfAction, keyOfScreenAction, viewerKey } from './keys.ts';

const key = (k: string, over: object = {}) => ({
  key: k,
  code: '',
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...over,
});

describe('viewerKey', () => {
  it('zooms with + and -', () => {
    expect(viewerKey(key('+'))).toBe('zoom-in');
    expect(viewerKey(key('='))).toBe('zoom-in');
    expect(viewerKey(key('-'))).toBe('zoom-out');
    expect(viewerKey(key('+', { metaKey: true }))).toBe('zoom-in');
  });

  it('goes to 100% with 0 and fits with 1, and as the shell does with Shift', () => {
    expect(viewerKey(key('0'))).toBe('zoom-100');
    expect(viewerKey(key('1'))).toBe('zoom-fit');
    expect(viewerKey(key(')', { code: 'Digit0', shiftKey: true }))).toBe('zoom-100');
    expect(viewerKey(key('!', { code: 'Digit1', shiftKey: true }))).toBe('zoom-fit');
  });

  it('leaves on Escape', () => {
    expect(viewerKey(key('Escape'))).toBe('leave');
  });

  it('picks the tools with V, I and C, as the canvas does: V inspects and I uses a screen', () => {
    expect(viewerKey(key('v'))).toBe('inspect');
    expect(viewerKey(key('I'))).toBe('look');
    expect(viewerKey(key('c'))).toBe('comment');
  });

  it('moves through an element with Enter and ⇧Enter, and copies its name with ⇧C', () => {
    expect(viewerKey(key('Enter'))).toBe('select-child');
    expect(viewerKey(key('Enter', { code: 'Enter', shiftKey: true }))).toBe('select-parent');
    expect(viewerKey(key('C', { code: 'KeyC', shiftKey: true }))).toBe('copy-name');
  });

  it('steps through the board with P', () => {
    expect(viewerKey(key('p'))).toBe('step-through');
  });

  it('ignores the editing keys the shell has', () => {
    expect(viewerKey(key('h'))).toBeNull();
    expect(viewerKey(key('n'))).toBeNull();
    expect(viewerKey(key('Backspace'))).toBeNull();
    expect(viewerKey(key('z', { code: 'KeyZ', metaKey: true }))).toBeNull();
    expect(viewerKey(key('0', { metaKey: true }))).toBeNull();
  });
});

describe('keyOfAction', () => {
  it('reads a shell action as the same key on the board', () => {
    expect(keyOfAction('tool-inspect')).toBe('inspect');
    expect(keyOfAction('tool-interact')).toBe('look');
    expect(keyOfAction('deselect')).toBe('leave');
    expect(keyOfAction('zoom-in')).toBe('zoom-in');
  });

  it('does nothing for what the viewer has no use for', () => {
    expect(keyOfAction('undo')).toBeNull();
    expect(keyOfAction('add-note')).toBeNull();
    expect(keyOfAction('add-doc')).toBeNull();
    expect(keyOfAction('add-heading')).toBeNull();
    expect(keyOfAction('help')).toBeNull();
  });
});

describe('keyOfScreenAction', () => {
  it('runs a key forwarded from a screen as the board’s, but never a tool’s, which a page’s script could send', () => {
    expect(keyOfScreenAction('deselect')).toBe('leave');
    expect(keyOfScreenAction('select-parent')).toBe('select-parent');
    expect(keyOfScreenAction('tool-inspect')).toBeNull();
    expect(keyOfScreenAction('tool-interact')).toBeNull();
    expect(keyOfScreenAction('tool-comment')).toBeNull();
    expect(keyOfScreenAction('undo')).toBeNull();
  });

  it('never starts stepping for a screen', () => {
    expect(keyOfScreenAction('step-through')).toBeNull();
  });
});

describe('boardKeyRuns', () => {
  it('runs every key as usual when nothing is being stepped through', () => {
    expect(boardKeyRuns('zoom-in', false, false)).toBe('run');
    expect(boardKeyRuns('leave', false, true)).toBe('run');
  });

  it('leaves Esc and P to the step, and takes the others without doing anything', () => {
    expect(boardKeyRuns('leave', true, false)).toBe('step');
    expect(boardKeyRuns('step-through', true, false)).toBe('step');
    expect(boardKeyRuns('zoom-in', true, false)).toBe('nothing');
  });

  it('keeps an open document’s keys, so Esc closes it and not the step', () => {
    expect(boardKeyRuns('leave', true, true)).toBe('run');
  });
});
