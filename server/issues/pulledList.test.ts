import { describe, expect, it } from 'vitest';
import { parsePulled, pulledChanged, pulledText } from './pulledList.ts';

const A = 'https://github.com/a/b/issues/1';
const B = 'https://github.com/a/b/issues/2';

describe('the list of pulled issues', () => {
  it('is sorted, one address to a line, and reads back', () => {
    const text = pulledText([B, A, B]);
    expect(text).toBe(`{\n  "version": 1,\n  "pulled": [\n    "${A}",\n    "${B}"\n  ]\n}\n`);
    expect(parsePulled(text)).toEqual({ pulled: [A, B], pushed: [] });
  });

  it('cannot be read when it is not all a list of addresses', () => {
    for (const text of [
      '<<<<<<< HEAD',
      '{"version":2,"pulled":[]}',
      '{"version":1,"pulled":[],"pushed":[]}',
      '{"version":3,"pulled":[]}',
      '{"version":1}',
      '{"version":1,"pulled":[1]}',
    ])
      expect(parsePulled(text)).toBeNull();
  });

  it('is the second version, and reads back, once something has been posted', () => {
    const text = pulledText([A], [`${A}#m_1`, `${A}#closed`]);
    expect(text).toContain('"version": 2');
    expect(parsePulled(text)).toEqual({ pulled: [A], pushed: [`${A}#closed`, `${A}#m_1`] });
    expect(parsePulled('{"version":2,"pulled":[],"pushed":[1]}')).toBeNull();
  });

  it('changed only when an address was added', () => {
    expect(pulledChanged([A], [A])).toBe(false);
    expect(pulledChanged([], [])).toBe(false);
    expect(pulledChanged([A], [A, B])).toBe(true);
  });
});
