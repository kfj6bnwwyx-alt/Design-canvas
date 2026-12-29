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

it('lets go on Escape, and when the focus moves on', () => {
  const panel = find('aside');
  restOn(panel);
  expect(heard(panel, 'Escape')).toEqual([]);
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

it('keeps a paste on a section from the board', () => {
  const panel = find('aside');
  const got = vi.fn();
  window.addEventListener('paste', got);
  restOn(panel);
  panel.dispatchEvent(new Event('paste', { bubbles: true }));
  window.removeEventListener('paste', got);
  expect(got).not.toHaveBeenCalled();
});
