// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { ELEMENT_TEXT_LIMIT } from '../shared/text.ts';
import { withShown } from './shownText.ts';

// happy-dom lays nothing out, so what the layout reads is written on the element.
const element = (innerText?: string, isConnected = true): Element => {
  const el = document.createElement('p');
  for (const [name, value] of Object.entries({ innerText, isConnected }))
    Object.defineProperty(el, name, { value, writable: true });
  return el;
};
const snap = { text: 'Orders12 new' };

describe('withShown', () => {
  it('adds the text as laid out, its spaces run together', () => {
    expect(withShown(element(' Orders\n\n12 new '), snap)).toEqual({ text: 'Orders12 new', shown: 'Orders 12 new' });
  });

  it.each([
    ['reads the same', 'Orders12 new'],
    ['is empty', ' \n '],
    ['is not there', undefined],
  ])('leaves it unset where the laid out text %s', (_, innerText) => {
    expect(withShown(element(innerText), snap)).toBe(snap);
  });

  it('keeps what was read for an element since taken out, which has no layout to read', () => {
    const el = element('Orders 12 new');
    withShown(el, snap);
    Object.assign(el, { innerText: 'Orders12 new', isConnected: false });
    expect(withShown(el, snap)).toEqual({ ...snap, shown: 'Orders 12 new' });
    // Its words changed since: what was read no longer names it.
    expect(withShown(el, { text: 'Invoices' })).toEqual({ text: 'Invoices' });
  });

  it('never says what is marked private, or typed, in the element', () => {
    for (const markup of ['<b data-private>Jane</b>', '<b contenteditable>Jane</b>']) {
      const el = element('Orders Jane');
      el.innerHTML = markup;
      expect(withShown(el, snap)).toBe(snap);
    }
  });

  it('cuts it as `text` is cut', () => {
    const { shown } = withShown(element('a '.repeat(ELEMENT_TEXT_LIMIT)), snap) as { shown?: string };
    expect(shown).toHaveLength(ELEMENT_TEXT_LIMIT);
    expect(shown?.endsWith('…')).toBe(true);
  });
});
