// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  BOARD_ONLY_ACTIONS,
  enterAfterClick,
  type KeyLike,
  keyBelongsToTarget,
  matchShortcut,
  normalizeWheel,
  PAGE_ACTIONS,
  runsOnRepeat,
} from './input.ts';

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
    expect(matchShortcut(key('p', 'KeyP'))).toBe('step-through');
    // ⌘P stays the browser's print.
    expect(matchShortcut(key('p', 'KeyP', { metaKey: true }))).toBeNull();
    expect(matchShortcut(key('N', 'KeyN', { shiftKey: true }))).toBe('add-doc');
    expect(matchShortcut(key('H', 'KeyH', { shiftKey: true }))).toBe('add-heading');
    expect(matchShortcut(key('l', 'KeyL'))).toBe('tool-connect');
    expect(matchShortcut(key('r', 'KeyR'))).toBe('tool-draw');
    expect(matchShortcut(key('r', 'KeyR', { metaKey: true }))).toBeNull();
    expect(matchShortcut(key('o', 'KeyO'))).toBe('toggle-outline');
    expect(matchShortcut(key('o', 'KeyO', { metaKey: true }))).toBeNull();
    expect(matchShortcut(key('Backspace', 'Backspace'))).toBe('delete');
    expect(matchShortcut(key('†', 'KeyT', { ctrlKey: true, altKey: true }))).toBe('tidy-up');
    // Layouts (and synthetic events) that report only the character
    expect(matchShortcut(key('?', ''))).toBe('help');
    expect(matchShortcut(key('\\', '', { metaKey: true }))).toBe('toggle-ui');
  });
  it('duplicates with ⌘D or Ctrl+D, and opens the menu with the menu key or Shift+F10', () => {
    expect(matchShortcut(key('d', 'KeyD', { metaKey: true }))).toBe('duplicate');
    expect(matchShortcut(key('d', 'KeyD', { ctrlKey: true }))).toBe('duplicate');
    expect(matchShortcut(key('D', 'KeyD', { metaKey: true, shiftKey: true }))).toBeNull();
    expect(matchShortcut(key('ContextMenu', 'ContextMenu'))).toBe('context-menu');
    expect(matchShortcut(key('F10', 'F10', { shiftKey: true }))).toBe('context-menu');
    expect(matchShortcut(key('F10', 'F10'))).toBeNull();
    expect(matchShortcut(key('F10', 'F10', { shiftKey: true, metaKey: true }))).toBeNull();
  });
  it('leaves R to the page on a published board, which has nothing to draw', () => {
    expect(BOARD_ONLY_ACTIONS.has('tool-draw')).toBe(true);
  });
  it('duplicates once for a held ⌘D, while held zoom keys keep zooming', () => {
    expect(runsOnRepeat('duplicate')).toBe(false);
    expect(runsOnRepeat('context-menu')).toBe(false);
    // A held P would open and close the step-through over and over.
    expect(runsOnRepeat('step-through')).toBe(false);
    expect(runsOnRepeat('zoom-in')).toBe(true);
  });
  it('leaves ⌘D to a field being typed in', () => {
    const field = document.createElement('input');
    expect(keyBelongsToTarget(field, key('d', 'KeyD', { metaKey: true }))).toBe(true);
    expect(keyBelongsToTarget(document.body, key('d', 'KeyD', { metaKey: true }))).toBe(false);
  });
  it('copies and pastes with ⌘C and ⌘V, which a page keeps for its own text', () => {
    expect(matchShortcut(key('c', 'KeyC', { metaKey: true }))).toBe('copy');
    expect(matchShortcut(key('v', 'KeyV', { ctrlKey: true }))).toBe('paste');
    expect(matchShortcut(key('C', 'KeyC', { metaKey: true, shiftKey: true }))).toBeNull();
    expect(PAGE_ACTIONS.has('copy') && PAGE_ACTIONS.has('paste')).toBe(true);
    expect(BOARD_ONLY_ACTIONS.has('copy') && BOARD_ONLY_ACTIONS.has('paste')).toBe(true);
    expect(runsOnRepeat('paste')).toBe(false);
  });
  it('leaves ⌘C and ⌘V to a field being typed in', () => {
    const field = document.createElement('textarea');
    expect(keyBelongsToTarget(field, key('c', 'KeyC', { metaKey: true }))).toBe(true);
    expect(keyBelongsToTarget(field, key('v', 'KeyV', { metaKey: true }))).toBe(true);
    expect(keyBelongsToTarget(document.body, key('v', 'KeyV', { metaKey: true }))).toBe(false);
  });
  it('leaves other keys alone', () => {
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

describe('enterAfterClick', () => {
  const enter = { key: 'Enter', code: 'Enter' } as KeyLike;
  const button = (html: string) => {
    document.body.innerHTML = html;
    return document.querySelector('button') as HTMLButtonElement;
  };

  it('is the board’s on a button of the canvas that the pointer clicked', () => {
    expect(enterAfterClick(button('<button>Undo</button>'), enter, true)).toBe(true);
  });

  it('is the button’s when the keyboard reached it', () => {
    expect(enterAfterClick(button('<button>Undo</button>'), enter, false)).toBe(false);
  });

  it('is the button’s in a menu or a dialog, however it was focused', () => {
    expect(enterAfterClick(button('<div role="menu"><button>Delete</button></div>'), enter, true)).toBe(false);
  });

  it('is nothing of the board’s for another key or another element', () => {
    const b = button('<button>Undo</button>');
    expect(enterAfterClick(b, { key: ' ', code: 'Space' } as KeyLike, true)).toBe(false);
    expect(enterAfterClick(document.body, enter, true)).toBe(false);
  });
});

describe('step through', () => {
  it('is the board’s own key, so a published page keeps its P', () => {
    expect(BOARD_ONLY_ACTIONS.has('step-through')).toBe(true);
  });
});
