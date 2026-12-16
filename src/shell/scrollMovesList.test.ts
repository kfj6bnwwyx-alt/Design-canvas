// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { scrollMovesList } from './TokenMenu.tsx';

describe('scrollMovesList', () => {
  const panel = document.createElement('div');
  const wrapper = document.createElement('div');
  const field = document.createElement('input');
  const list = document.createElement('div');
  wrapper.append(list);
  panel.append(wrapper, field);
  document.body.append(panel);

  it('is true for the page and for a scroller that holds the button', () => {
    expect(scrollMovesList(document, wrapper)).toBe(true);
    expect(scrollMovesList(panel, wrapper)).toBe(true);
  });

  it('is false for the list’s own scroll, a text field scrolling its text, or no list', () => {
    expect(scrollMovesList(list, wrapper)).toBe(false);
    expect(scrollMovesList(field, wrapper)).toBe(false);
    expect(scrollMovesList(document, null)).toBe(false);
  });
});
