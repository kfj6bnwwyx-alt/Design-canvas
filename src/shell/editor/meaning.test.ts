import { describe, expect, it } from 'vitest';
import { meaning } from './meaning.ts';
import { editorSchema } from './schema.ts';

const schema = editorSchema();
const linked = (text: string, href: string, ...marks: string[]) =>
  schema.text(text, [schema.marks.link.create({ href }), ...marks.map((m) => schema.marks[m as 'bold'].create())]);
const para = (...kids: ReturnType<typeof linked>[]) => schema.node('paragraph', null, kids);

describe('what a block says', () => {
  it('is the same for a link’s address however it is spelled, as it’s written normalised', () => {
    expect(meaning(para(linked('x', 'https://e.com')))).toBe(meaning(para(linked('x', 'https://e.com/'))));
    expect(meaning(para(linked('x', 'HTTPS://E.COM/a')))).toBe(meaning(para(linked('x', 'https://e.com/a'))));
  });

  it('tells links to different addresses apart, whatever words are in them', () => {
    const one = para(linked('x!', 'https://e.com/bold+italic', 'bold'));
    const other = para(linked('x!', 'https://e.com/', 'bold'));
    expect(meaning(one, true)).not.toBe(meaning(other, true));
  });

  it('only takes emphasis off punctuation when loose, never part of an address', () => {
    const bold = para(linked('!', 'https://e.com/strike', 'bold'));
    const plain = para(linked('!', 'https://e.com/strike'));
    expect(meaning(bold, true)).toBe(meaning(plain, true));
    expect(meaning(bold, true)).toContain('https://e.com/strike');
  });

  it('reads a line end in text as a space only in code, not in a link whose address says code', () => {
    const text = (href: string) => para(linked('a\nb', href));
    expect(meaning(text('https://e.com/code'))).toBe(meaning(text('https://e.com/x')).replaceAll('/x', '/code'));
  });
});
