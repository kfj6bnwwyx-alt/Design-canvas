import { describe, expect, it } from 'vitest';
import { MAX_SELECTOR, parseElementRef } from './elementRef.ts';

const ref = { page: '/cards', selector: 'main > button', text: 'Book', html: '<button class="primary">Book</button>' };

describe('parseElementRef', () => {
  it('keeps only the fields it knows', () => {
    expect(parseElementRef({ ...ref, extra: 1 })).toEqual(ref);
  });

  it('reads an element with no text', () => {
    expect(parseElementRef({ ...ref, text: '' })).toEqual({ ...ref, text: '' });
  });

  it.each([
    ['no selector', { ...ref, selector: '' }],
    ['a selector too long', { ...ref, selector: 'a'.repeat(MAX_SELECTOR + 1) }],
    ['a page that is no path', { ...ref, page: 'https://elsewhere.example/' }],
    ['text that is no string', { ...ref, text: 4 }],
    ['nothing', null],
  ])('refuses %s', (_, value) => {
    expect(parseElementRef(value)).toBeNull();
  });
});
