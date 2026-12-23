import { describe, expect, it } from 'vitest';
import { parseSrcset, rankOf, writeSrcset } from './srcset.ts';

const read = (text: string) => parseSrcset(text).map((c) => [c.url, c.descriptor]);

describe('parseSrcset', () => {
  it('reads each address with its width or density', () => {
    expect(read(' /a.png 1x, /b.png 2x ,/c.png 800w')).toEqual([
      ['/a.png', '1x'],
      ['/b.png', '2x'],
      ['/c.png', '800w'],
    ]);
  });

  it('reads an address with no descriptor, and keeps the commas inside one', () => {
    expect(read('/a.png, /b.png')).toEqual([
      ['/a.png', ''],
      ['/b.png', ''],
    ]);
    expect(read('data:image/png;base64,AAAA 2x, /img?w=1,2 1x')).toEqual([
      ['data:image/png;base64,AAAA', '2x'],
      ['/img?w=1,2', '1x'],
    ]);
    expect(read('')).toEqual([]);
    expect(read(' , ,')).toEqual([]);
  });

  it('writes them back', () => {
    expect(writeSrcset(parseSrcset('/a.png ,/b.png  2x'))).toBe('/a.png, /b.png 2x');
  });
});

describe('rankOf', () => {
  it('puts a wider or denser picture first; none said is 1x', () => {
    expect(rankOf('800w')).toBe(800);
    expect(rankOf('2x')).toBe(2);
    expect(rankOf('')).toBe(1);
    expect(rankOf('nonsense')).toBe(1);
  });
});
