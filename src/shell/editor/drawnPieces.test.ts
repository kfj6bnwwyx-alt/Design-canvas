import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { type MdInline, parseDocument } from '../../shared/markdown.ts';
import { drawnPieces } from './drawnPieces.ts';
import { isPiece, pieceText } from './pieces.ts';
import { editorSchema } from './schema.ts';
import { readDoc, sourcesOf, writeDocument } from './sourceDoc.ts';

const schema = editorSchema();

function read(body: string) {
  const r = readDoc(body, schema);
  if (!r) throw new Error('not read');
  return r;
}

const plain = (nodes: MdInline[]): string =>
  nodes
    .map((n) =>
      'text' in n ? n.text : 'children' in n ? plain(n.children) : n.t === 'image' ? n.alt : n.t === 'note' ? n.n : '',
    )
    .join('');

/** Each piece drawn as something else, its characters and what's drawn. */
function drawn(body: string): [string, string | number][] {
  const { doc } = read(body);
  return drawnPieces(doc).map(({ pos, drawn: d }) => {
    const node = doc.nodeAt(pos);
    if (!node || !isPiece(node)) throw new Error('not at a piece');
    return [pieceText(node), d.t === 'note' ? d.n : plain(d.children)];
  });
}

/** The numbers the reader gives the footnotes in the document's body, in order. */
function readerNumbers(body: string): number[] {
  const out: number[] = [];
  JSON.stringify(
    parseDocument(body).filter((b) => b.t !== 'notes'),
    (_, v) => {
      if (v?.t === 'note') out.push(v.n);
      return v;
    },
  );
  return out;
}

describe('footnotes', () => {
  it('have the number the reader gives them: by where each is first cited, wherever that is', () => {
    const body = `# Title[^b]

One[^a] and again[^b].

- in a list[^c]
  - deeper[^A]

> quoted[^d]

| a[^e] | b |
| --- | --- |
| c | d[^a] |

[^a]: A, see[^z].
[^b]: B
[^c]: C
[^d]: D
[^e]: E
[^z]: Z
`;
    const numbers = drawn(body).map(([, n]) => n);
    expect(numbers).toEqual([1, 2, 1, 3, 2, 4, 5, 2]);
    expect(numbers).toEqual(readerNumbers(body));
  });

  it('count one cited in a block shown as its Markdown, or inside a link', () => {
    const body = `A tag <b\nid="x">over two lines[^x].

A [link with[^y]][r] and after[^z].

[r]: docs/a.md
[^x]: X
[^y]: Y
[^z]: Z
`;
    expect(read(body).doc.firstChild?.type.name).toBe('mdKept');
    expect(drawn(body)).toEqual([
      ['[link with[^y]][r]', 'link with2'],
      ['[^z]', 3],
    ]);
    expect(readerNumbers(body)).toEqual([1, 2, 3]);
  });

  it('are renumbered as the text changes, and characters again once their definition is gone', () => {
    const body = 'One[^a] two[^b].\n\n[^a]: A\n\n[^b]: B\n';
    const { doc } = read(body);
    const numbers = (d: typeof doc) => drawnPieces(d).map((p) => (p.drawn.t === 'note' ? p.drawn.n : null));
    expect(numbers(doc)).toEqual([1, 2]);
    // The first marker deleted.
    expect(numbers(new Transform(doc).delete(4, 5).doc)).toEqual([1]);
    // The first definition deleted.
    const start = doc.child(0).nodeSize;
    const gone = new Transform(doc).delete(start, start + doc.child(1).nodeSize).doc;
    expect(drawnPieces(gone)).toEqual([{ pos: 9, drawn: { t: 'note', n: 1 } }]);
  });
});

describe('references', () => {
  it('are links with their text and its formatting, wherever they point', () => {
    const body = `See [the **plan**][p], [P], [p][] and ![a shot][shot], [![badge][shot]][p], [a][local].

[p]: https://example.com/
[shot]: https://example.com/a.png
[local]: ../a.md
`;
    expect(drawn(body)).toEqual([
      ['[the **plan**][p]', 'the plan'],
      ['[P]', 'P'],
      ['[p][]', 'p'],
      ['![a shot][shot]', 'a shot'],
      ['[![badge][shot]][p]', 'badge'],
      ['[a][local]', 'a'],
    ]);
    const first = drawnPieces(read(body).doc)[0]?.drawn;
    expect(first).toEqual({
      t: 'link',
      children: [
        { t: 'text', text: 'the ' },
        { t: 'strong', children: [{ t: 'text', text: 'plan' }] },
      ],
    });
  });

  it('with labels written oddly are still found', () => {
    const body = 'A [x][Two  Words] and [ẞ] and [a\\]b].\n\n[two words]: /a\n\n[SS]: /b\n\n[a\\]b]: /c\n';
    expect(drawn(body).map(([md]) => md)).toEqual(['[x][Two  Words]', '[ẞ]', '[a\\]b]']);
  });

  it('leave an image with no text, HTML and a titled link as their characters', () => {
    const body = 'An ![][i], [![][i]][i], <b>x</b> and [t](https://e.com "T").\n\n[i]: https://e.com/i.png\n';
    expect(drawn(body)).toEqual([]);
  });
});

it('is only the drawing: the file is written as it was, byte for byte, and a changed line keeps their characters', () => {
  const body = 'A  [ref][r] and a note[^1]\nhere.\n\n[r]: https://example.com/\n[^1]: The note.\n';
  const r = read(body);
  const sources = sourcesOf(r.doc, r);
  expect(drawn(body)).toHaveLength(2);
  expect(writeDocument(r.doc, sources).markdown).toBe(body);
  const typed = new Transform(r.doc).insert(1, schema.text('So ')).doc;
  expect(writeDocument(typed, sources).markdown).toBe(body.replace('A  [', 'So A  ['));
});
