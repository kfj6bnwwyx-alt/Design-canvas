import { describe, expect, it } from 'vitest';
import { asTyped, fromTyped, hasLoneCr, mostlyEnds, restorer, withEnding, withoutCr } from './lineEnds.ts';

describe('line endings', () => {
  it('finds a carriage return that ends no CR LF', () => {
    expect(hasLoneCr('a\r\nb\r\n')).toBe(false);
    expect(hasLoneCr('a\rb')).toBe(true);
    expect(hasLoneCr('a\r\nb\r')).toBe(true);
    expect(hasLoneCr('a\n\rb')).toBe(true);
  });

  it('says which ending most lines have, LF on a tie', () => {
    expect(mostlyEnds('a\r\nb\r\nc\n')).toBe('\r\n');
    expect(mostlyEnds('a\r\nb\nc\n')).toBe('\n');
    expect(mostlyEnds('a\r\nb\n')).toBe('\n');
    expect(mostlyEnds('no ends')).toBe('\n');
  });

  it('writes LF text with another ending, and back', () => {
    expect(withEnding('a\n\nb', '\r\n')).toBe('a\r\n\r\nb');
    expect(withEnding('a\nb', '\n')).toBe('a\nb');
    expect(withoutCr('a\r\nb\nc\r\n')).toBe('a\nb\nc\n');
  });

  it('finds offsets of the text without carriage returns in the text itself', () => {
    const text = 'ab\r\ncd\nef\r\n';
    const lf = withoutCr(text);
    const at = restorer(text);
    expect(lf).toBe('ab\ncd\nef\n');
    // Before each line's first letter, and at the end of a line's text and after its ending.
    expect([0, 2, 3, 5, 6, 8, 9].map(at)).toEqual([0, 2, 4, 6, 7, 9, 11]);
    expect(text.slice(at(3), at(5))).toBe('cd');
    expect(text.slice(at(0), at(3))).toBe('ab\r\n');
  });

  it('is the identity for a text with no carriage returns', () => {
    const at = restorer('a\nb\n');
    expect([0, 1, 4].map(at)).toEqual([0, 1, 4]);
  });
});

describe('a text box over a file', () => {
  it('shows every line end as LF', () => {
    expect(asTyped('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
  });

  it('gives back what is typed with the ending the file mostly had', () => {
    expect(fromTyped('a\nb\nc', 'x\r\ny\r\n')).toBe('a\r\nb\r\nc');
    expect(fromTyped('a\nb', 'x\ny\n')).toBe('a\nb');
    expect(fromTyped('a\nb', 'one line')).toBe('a\nb');
    expect(fromTyped('a\nb', 'x\r\ny\nz\n')).toBe('a\nb');
  });
});
