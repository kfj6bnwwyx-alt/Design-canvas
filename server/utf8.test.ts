import { describe, expect, it } from 'vitest';
import { decodeUtf8 } from './utf8.ts';

describe('decodeUtf8', () => {
  it('reads well-formed text, byte-order mark and all', () => {
    expect(decodeUtf8(Buffer.from('café ✓ 😀'))).toBe('café ✓ 😀');
    expect(decodeUtf8(Buffer.from('﻿hi'))).toBe('﻿hi');
    expect(decodeUtf8(new Uint8Array())).toBe('');
  });

  it('refuses bytes that are not UTF-8, whatever size they come to', () => {
    expect(decodeUtf8(Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBeNull(); // Latin-1 "café"
    expect(decodeUtf8(Buffer.from([0xc3]))).toBeNull(); // cut short
    expect(decodeUtf8(Buffer.from([0xff, 0xfe]))).toBeNull();
  });

  it('takes a real replacement character, which the old size check could confuse with a bad byte', () => {
    expect(decodeUtf8(Buffer.from('a�b'))).toBe('a�b');
  });
});
