import { describe, expect, it } from 'vitest';
import { boardFileText, parseStampNote, stampOnLoad, stampText, withoutStamp } from './boardStamp.ts';

describe('boardStamp', () => {
  it('leaves the stamp out of the file', () => {
    expect(withoutStamp({ a: 1, savedAt: 5 })).toEqual({ a: 1 });
    expect(boardFileText({ a: 1, savedAt: 5 })).toBe('{\n  "a": 1\n}\n');
    expect(boardFileText({ a: 1, savedAt: 5, savedBy: 'p_1' })).toBe('{\n  "a": 1\n}\n');
  });

  it('reads the sidecar as untrusted', () => {
    expect(parseStampNote(stampText(7, 'text'))?.savedAt).toBe(7);
    const long = `{"x":"${'a'.repeat(600)}"}`;
    for (const bad of [null, '', '{', '[]', '{"savedAt":"7","hash":"x"}', '{"savedAt":1.5,"hash":"x"}', long]) {
      expect(parseStampNote(bad)).toBeNull();
    }
  });

  it('keeps the stamp given to this very text, and takes a later one for any other', () => {
    const note = parseStampNote(stampText(7, 'text'));
    expect(stampOnLoad('text', {}, note, 1000)).toBe(7);
    expect(stampOnLoad('other', {}, note, 1000)).toBe(1000);
    expect(stampOnLoad('other', {}, note, 3)).toBe(8);
  });

  it('takes the stamp an old file carries when there is no sidecar, and a new one when there is none at all', () => {
    expect(stampOnLoad('t', { savedAt: 42 }, null, 1000)).toBe(42);
    expect(stampOnLoad('t', {}, null, 1000)).toBe(1000);
  });
});
