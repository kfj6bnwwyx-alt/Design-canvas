// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { restOn } from './panelFocus.ts';

beforeEach(() => {
  document.body.innerHTML = '<aside><input></aside><button type="button">Claude</button>';
});

/** The keys of `keys` that get past `at` to the board, which listens on the window. */
function heard(at: Element, ...keys: string[]): string[] {
  const got = vi.fn();
  window.addEventListener('keydown', got);
  for (const key of keys) at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  window.removeEventListener('keydown', got);
  return got.mock.calls.map(([e]) => (e as KeyboardEvent).key);
}

/** Whether a keydown with these gets to the board. */
function press(at: Element, init: KeyboardEventInit): boolean {
  const got = vi.fn();
  window.addEventListener('keydown', got);
  at.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
  window.removeEventListener('keydown', got);
  return got.mock.calls.length > 0;
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector) as HTMLElement;

it('keeps what is typed on a section from the board, and lets Tab by', () => {
  const panel = find('aside');
  restOn(panel);
  expect(document.activeElement).toBe(panel);
  expect(heard(panel, 'h', 'Backspace', 'Tab')).toEqual(['Tab']);
});

it('leaves the keys of a field in the section alone', () => {
  restOn(find('aside'));
  expect(heard(find('input'), 'h')).toEqual(['h']);
});

it('lets go on Escape, which is still the board’s, and when the focus moves on', () => {
  const panel = find('aside');
  restOn(panel);
  expect(heard(panel, 'Escape')).toEqual(['Escape']);
  expect(document.activeElement).not.toBe(panel);
  expect(panel.hasAttribute('tabindex')).toBe(false);
  restOn(panel);
  find('input').focus();
  expect(panel.hasAttribute('tabindex')).toBe(false);
});

it('keeps only the keys that delete from the board on a button', () => {
  const button = find('button');
  restOn(button);
  expect(heard(button, 'Backspace', 'Delete', 'h', 'Escape')).toEqual(['h', 'Escape']);
  button.blur();
  expect(heard(button, 'Backspace')).toEqual(['Backspace']);
});

it('keeps only what deletes or types, so the ⌘ shortcuts and the arrows are the board’s', () => {
  const panel = find('aside');
  restOn(panel);
  expect(heard(panel, 'Enter', ' ', 'Delete', 'ArrowUp', 'F10')).toEqual(['ArrowUp', 'F10']);
  expect(press(panel, { key: 'd', metaKey: true })).toBe(true);
  expect(press(panel, { key: '=', ctrlKey: true })).toBe(true);
  expect(press(panel, { key: 'V', shiftKey: true })).toBe(false);
});

it('is marked while it rests, for a press on the board to let go of it', () => {
  const panel = find('aside');
  restOn(panel);
  expect(panel.hasAttribute('data-resting')).toBe(true);
  panel.blur();
  expect(panel.hasAttribute('data-resting')).toBe(false);
});

it('keeps only the keys that delete where no one was typing', () => {
  const panel = find('aside');
  restOn(panel, false);
  expect(heard(panel, 'Backspace', 'Delete', 'h')).toEqual(['h']);
  expect(panel.hasAttribute('data-resting')).toBe(true);
});
