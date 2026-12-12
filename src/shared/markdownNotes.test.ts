import { describe, expect, it } from 'vitest';
import {
  MAX_NODES,
  type MdBlock,
  type MdInline,
  parseDocument,
  parseMarkdown,
  parseMarkdownSpans,
} from './markdown.ts';

const markers = (blocks: MdBlock[]) => {
  const found: string[] = [];
  const walk = (nodes: MdInline[]) => {
    for (const n of nodes) {
      if (n.t === 'note') found.push(`${n.id}:${n.n}:${n.k}`);
      else if ('children' in n) walk(n.children);
    }
  };
  for (const b of blocks) if (b.t === 'paragraph') walk(b.children);
  return found;
};
const notesOf = (blocks: MdBlock[]) => {
  const last = blocks.at(-1);
  return last?.t === 'notes' ? last.items : [];
};

describe('footnotes in a document being shown', () => {
  it('number the markers by where each note is first cited, and put the notes at the foot', () => {
    const blocks = parseDocument(
      'Second[^b] and first[^a], second again[^b].\n\n[^a]: The *first* note.\n[^b]: The second.\n',
    );
    expect(markers(blocks)).toEqual(['b:1:1', 'a:2:1', 'b:1:2']);
    const items = notesOf(blocks);
    expect(items.map((i) => [i.id, i.n, i.refs])).toEqual([
      ['b', 1, 2],
      ['a', 2, 1],
    ]);
    expect(items[1]?.children[0]).toMatchObject({ t: 'paragraph' });
    // The definitions themselves show nothing where they were written.
    expect(blocks.filter((b) => b.t === 'paragraph')).toHaveLength(1);
  });

  it('give a note that cites another a number after the ones before it, and read notes of many blocks', () => {
    const blocks = parseDocument('Text[^a].\n\n[^a]: See also[^b].\n\n    More of a.\n\n[^b]: Inner.\n');
    expect(notesOf(blocks).map((i) => [i.id, i.n, i.children.length])).toEqual([
      ['a', 1, 2],
      ['b', 2, 1],
    ]);
  });

  it('leave a marker with no note as its label, and a note nothing cites out', () => {
    const blocks = parseDocument('Text[^x] and [^y].\n\n[^y]: Cited.\n[^z]: Not cited.\n');
    expect(notesOf(blocks).map((i) => i.id)).toEqual(['y']);
    expect(markers(blocks)).toEqual(['y:1:1']);
    const lone = parseDocument('Only[^x].');
    expect(lone).toEqual([{ t: 'paragraph', children: [{ t: 'text', text: 'Only[^x].' }] }]);
  });

  it('keep a note defined inside a list or a quote', () => {
    const blocks = parseDocument('Text[^a].\n\n> [^a]: In a quote.\n');
    expect(notesOf(blocks)).toHaveLength(1);
  });

  it('never show more than the document may hold', () => {
    const many = Array.from({ length: 300 }, (_, i) => `[^${i}]`).join(' ');
    const defs = Array.from({ length: 300 }, (_, i) => `[^${i}]: n${i}`).join('\n');
    const blocks = parseDocument(`${many}\n\n${defs}`);
    expect(JSON.stringify(blocks).length).toBeLessThan(MAX_NODES * 200);
    expect(notesOf(blocks).length).toBeGreaterThan(0);
  });
});

describe('footnotes in what the editor reads', () => {
  it('stay as they were: the marker is its label and the definition is nothing', () => {
    const text = 'Text[^1].\n\n[^1]: The note.\n';
    expect(parseMarkdown(text)).toEqual([
      {
        t: 'paragraph',
        children: [
          { t: 'text', text: 'Text' },
          { t: 'text', text: '[1]' },
          { t: 'text', text: '.' },
        ],
      },
    ]);
    expect(parseMarkdownSpans(text)?.every((s) => s.blocks.every((b) => b.t !== 'notes'))).toBe(true);
  });
});
