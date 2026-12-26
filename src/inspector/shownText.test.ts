import { describe, expect, it } from 'vitest';
import { ELEMENT_TEXT_LIMIT } from '../shared/text.ts';
import { withShown } from './shownText.ts';

const element = (innerText?: string, isConnected = true) => ({ innerText, isConnected }) as unknown as Element;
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
    const el = { innerText: 'Orders 12 new', isConnected: true };
    withShown(el as unknown as Element, snap);
    Object.assign(el, { innerText: 'Orders12 new', isConnected: false });
    expect(withShown(el as unknown as Element, snap)).toEqual({ ...snap, shown: 'Orders 12 new' });
    // Its words changed since: what was read no longer names it.
    expect(withShown(el as unknown as Element, { text: 'Invoices' })).toEqual({ text: 'Invoices' });
  });

  it('cuts it as `text` is cut', () => {
    const { shown } = withShown(element('a '.repeat(ELEMENT_TEXT_LIMIT)), snap) as { shown?: string };
    expect(shown).toHaveLength(ELEMENT_TEXT_LIMIT);
    expect(shown?.endsWith('…')).toBe(true);
  });
});
