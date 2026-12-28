// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { holdLetters, holdsLetters } from './heldLetters.ts';

afterEach(() => document.body.replaceChildren());

/** A tab with the focus, holding letters, beside another button. */
function held() {
  const tab = document.createElement('button');
  const other = document.createElement('button');
  document.body.append(tab, other);
  tab.focus();
  holdLetters(tab);
  return { tab, other };
}

const key = (el: Element, name: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

describe('holdLetters', () => {
  it('holds while letters are typed there, and holds nothing elsewhere', () => {
    const { tab, other } = held();
    key(tab, 'r');
    expect(holdsLetters(tab)).toBe(true);
    expect(holdsLetters(other)).toBe(false);
    expect(holdsLetters(window)).toBe(false);
  });

  it('ends on a click anywhere, on Tab, on Esc and when the focus goes elsewhere', () => {
    const ways = [
      () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
      (tab: HTMLElement) => key(tab, 'Tab'),
      (tab: HTMLElement) => key(tab, 'Escape'),
      (_: HTMLElement, other: HTMLElement) => other.focus(),
    ];
    for (const way of ways) {
      const { tab, other } = held();
      way(tab, other);
      expect(holdsLetters(tab), String(way)).toBe(false);
      document.body.replaceChildren();
    }
  });

  it('lasts through the window losing the focus, which leaves it on the tab', () => {
    const { tab } = held();
    tab.dispatchEvent(new FocusEvent('blur'));
    expect(holdsLetters(tab)).toBe(true);
  });
});
