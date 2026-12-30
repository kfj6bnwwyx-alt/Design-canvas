import { describe, expect, it } from 'vitest';
import { readJsxTag } from './jsxTag.ts';

const read = (tag: string) => {
  const name = /^<[\w.]+/.exec(tag)?.[0].length ?? 0;
  const found = readJsxTag(tag, name);
  return {
    ...found,
    parts: found.parts.map((p) =>
      p.spread ? { spread: true } : { name: p.name, value: p.value === null ? null : tag.slice(p.value, p.end) },
    ),
  };
};

describe('readJsxTag', () => {
  it('reads each attribute with what is written for it', () => {
    expect(read('<A b="x y" c={d > 1} e disabled />').parts).toEqual([
      { name: 'b', value: '"x y"' },
      { name: 'c', value: '{d > 1}' },
      { name: 'e', value: null },
      { name: 'disabled', value: null },
    ]);
  });

  it('tells a spread from a comment, and says whether the tag closes itself', () => {
    const found = read('<A {...rest} {/* b="no" */} c="1">');
    expect(found.parts).toEqual([{ spread: true }, { name: 'c', value: '"1"' }]);
    expect(found.selfClosing).toBe(false);
    expect(found.closed).toBe(true);
    expect(read('<A />').selfClosing).toBe(true);
  });

  it('says so of a tag that never closes', () => {
    expect(read('<A b={').closed).toBe(false);
  });
});
