import { describe, expect, it } from 'vitest';
import { marksLeftOff } from './leftOff.ts';
import { editorSchema } from './schema.ts';

const schema = editorSchema();
const bold = () => [schema.marks.bold.create()];
const para = (...parts: [string, boolean][]) =>
  schema.node(
    'paragraph',
    null,
    parts.map(([text, b]) => schema.text(text, b ? bold() : [])),
  );

describe('marks left off', () => {
  it('names the letters that lost a mark, joined up', () => {
    expect(marksLeftOff(para(['Note:)', true], ['x', false]), para(['Note', true], [':)x', false]))).toEqual([
      { from: 5, to: 7, mark: 'bold' },
    ]);
  });

  it('is empty when nothing was left off', () => {
    expect(marksLeftOff(para(['a', true]), para(['a', true]))).toEqual([]);
  });

  it('is null for a mark the block has not, or other text', () => {
    expect(marksLeftOff(para(['a', false]), para(['a', true]))).toBeNull();
    expect(marksLeftOff(para(['a', true]), para(['b', true]))).toBeNull();
  });

  it('finds letters in a list by where they are in the block', () => {
    const list = (p: ReturnType<typeof para>) => schema.node('bulletList', null, [schema.node('listItem', null, [p])]);
    expect(marksLeftOff(list(para(['a.', true], ['b', false])), list(para(['a', true], ['.b', false])))).toEqual([
      { from: 4, to: 5, mark: 'bold' },
    ]);
  });
});
