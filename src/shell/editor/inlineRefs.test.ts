import type { Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { applyFixes, fixNames } from './fixes.ts';
import { readBlock } from './fresh.ts';
import { markdownSlice } from './paste.ts';
import { isPiece, pieceText, standIns } from './pieces.ts';
import { editorSchema } from './schema.ts';
import { meaning, readDoc, sourcesOf, writeBlock, writeDocument } from './sourceDoc.ts';

const schema = editorSchema();
const NONE = { before: null, after: null };

function read(body: string) {
  const r = readDoc(body, schema);
  if (!r) throw new Error('not read');
  return { doc: r.doc, sources: sourcesOf(r.doc, r) };
}

const kinds = (doc: PmNode) => doc.content.content.map((n) => n.type.name);

/** The pieces kept as written in a node, each as the person sees it. */
function piecesIn(doc: PmNode): string[] {
  const out: string[] = [];
  doc.descendants((n) => {
    if (isPiece(n)) out.push(pieceText(n));
  });
  return out;
}

/** Where a text first is in the document. */
function placeOf(doc: PmNode, text: string): number {
  let at = -1;
  doc.descendants((n, pos) => {
    const i = n.isText ? (n.text ?? '').indexOf(text) : -1;
    if (at < 0 && i >= 0) at = pos + i;
  });
  if (at < 0) throw new Error(`no ${text}`);
  return at;
}

/** The file after an edit of the document it opens as, and what was changed so it could be written. */
function edited(body: string, edit: (tr: Transform) => void) {
  const { doc, sources } = read(body);
  const tr = new Transform(doc);
  edit(tr);
  const out = writeDocument(tr.doc, sources);
  return {
    markdown: out.markdown,
    fixes: fixNames(out.fixes),
    shown: applyFixes(new Transform(tr.doc), out.fixes).doc,
  };
}

const typed = (before: string, text: string) => (tr: Transform) =>
  tr.insert(placeOf(tr.doc, before) + before.length, schema.text(text));
const deleted = (text: string) => (tr: Transform) => {
  const at = placeOf(tr.doc, text);
  tr.delete(at, at + text.length);
};

const DEFS = '\n[^1]: The note.\n[^x y]: no\n\n[ref]: https://e.com/r\n[b]: /relative "T"\n[x]: https://e.com/x\n';

describe.each([
  ['a footnote', '[^1]'],
  ['a reference link', '[the text][ref]'],
  ['a reference link with nothing in its second brackets', '[ref][]'],
  ['a reference link of one part', '[ref]'],
  ['a reference with formatting in it', '[a **bold** `one`][Ref]'],
  ['a reference to an address that is not shown as a link', '[there][b]'],
  ['a reference image', '![alt *text*][ref]'],
  ['a titled link', '[a](https://e.com/u "t")'],
  ['a titled link written another way', '[a *b*]( <https://e.com/u>  \'a "t"\' )'],
  ['a titled image', '![a](https://e.com/i.png (t))'],
  ['a relative link', '[a *b*](./page.md#top)'],
  ['a relative link whose text is its address', '[page.md](page.md)'],
  ['a link to a heading', '[down](#more)'],
  ['a mail link', '[me@e.com](mailto:me@e.com)'],
  ['a link that is never followed', '[a](javascript:alert(1))'],
  ['a relative link with a title', '[a](<../a b.md> "t")'],
  ['a relative image', '![a *b*](./a.png)'],
  ['a relative image with a title', "![](img/a.png 't')"],
])('%s in a line of text', (_, piece) => {
  const list = `* one\n* two ${piece}, and more\n* three\n`;
  const body = `${list}${DEFS}`;

  it('is a piece of its own, in a block that stays formatted and is written back byte for byte', () => {
    const { doc, sources } = read(body);
    expect(doc.child(0).type.name).toBe('bulletList');
    expect(piecesIn(doc)).toEqual([piece]);
    expect(
      kinds(doc)
        .slice(1)
        .every((k) => k === 'mdKept'),
    ).toBe(true);
    expect(writeDocument(doc, sources).markdown).toBe(body);
  });

  it('is written exactly as it was when its block changes', () => {
    expect(edited(body, typed('one', '!'))).toMatchObject({
      markdown: body.replace('* one', '- one!').replace(/^\* /gm, '- '),
      fixes: [],
    });
  });

  it.each([
    ['a heading', `## Title ${piece}\n`],
    ['a quote', `> quoted ${piece}\n`],
    ['a table', `| a | ${piece} |\n| --- | --- |\n| ${piece} | b |\n`],
    ['formatting', `So **bold ${piece} and** *${piece}* more.\n`],
    ['a task', `- [ ] do ${piece}\n`],
    ['a line of its own', `${piece}\n`],
    ['text right against it', `word${piece}word\n`],
  ])('is shown in %s, and reads back when the block is written afresh', (_name, text) => {
    const { doc } = read(`${text}${DEFS}`);
    expect(piecesIn(doc).every((p) => p === piece)).toBe(true);
    expect(piecesIn(doc).length).toBeGreaterThan(0);
    const fresh = writeBlock(doc.child(0), NONE);
    expect(fresh.fixes).toEqual([]);
    const back = readBlock(fresh.md, schema, standIns(doc.child(0)));
    expect(back && meaning(back)).toBe(meaning(doc.child(0)));
  });

  it.each(['(x)', ': x', '[x]', '[ref]', '!', '`', '\\', '[', ']', '^', 'www.e.com', '<b>'])(
    'keeps its meaning with %j typed on either side of it',
    (text) => {
      for (const at of ['before', 'after']) {
        const out = edited(`x${piece}y\n${DEFS}`, (tr) => {
          const x = placeOf(tr.doc, 'x');
          if (at === 'after') tr.replaceWith(x + 2, x + 3, schema.text(text)).delete(x, x + 1);
          else tr.replaceWith(x, x + 1, schema.text(text));
        });
        const back = read(out.markdown).doc;
        expect(piecesIn(back)).toEqual([piece]);
        expect(meaning(back.child(0))).toBe(meaning(out.shown.child(0)));
        expect(out.shown.child(0).textContent.replace('y', '').trim()).toBe(text);
      }
    },
  );
});

describe('what follows a reference', () => {
  it.each(['*see [ref]<https://e.com/a_b>*', '**~~a~~[ref]<https://e.com/a>**'])(
    'an address after one, in the same emphasis, is written as an address, since a `[` would carry it on: %s',
    (md) => {
      const doc = readDoc(`${md}\n${DEFS}`, schema)?.doc as PmNode;
      expect(doc.child(0).type.name).toBe('paragraph');
      expect(writeBlock(doc.child(0), NONE).md).toBe(md);
    },
  );

  it.each([
    ['a [ref] (x) b\n', ' (x)', '(x)', 'a [ref]\\(x) b\n'],
    ['[ref] : x\n', ' : x', ': x', '[ref]\\: x\n'],
    ['[^1] : x\n', ' : x', ': x', '[^1]\\: x\n'],
  ])('is escaped where it would carry it on: %j', (line, was, now, out) => {
    const got = edited(`${line}${DEFS}`, (tr) => {
      const at = placeOf(tr.doc, was);
      tr.replaceWith(at, at + was.length, schema.text(now));
    });
    expect(got).toMatchObject({ markdown: `${out}${DEFS}`, fixes: [] });
  });

  it('is not escaped where it wouldn’t', () => {
    const body = `See [ref]: and [the text][ref](x).\n${DEFS}`;
    expect(edited(body, typed('See', '!')).markdown).toBe(body.replace('See', 'See!'));
  });

  it.each([
    ['another reference', 'a [ref] and [x] b\n', 'a [ref] [x] b\n'],
    ['a footnote', 'a [ref] and [^1] b\n', 'a [ref] [^1] b\n'],
    ['a link', 'a [ref] and [z](https://e.com/z) b\n', 'a [ref] [z](https://e.com/z) b\n'],
    ['a reference, after a reference image', 'a ![ref] and [x] b\n', 'a ![ref] [x] b\n'],
  ])('is kept apart by a space when it is %s, and the editor shows the space', (_, line, out) => {
    const got = edited(`${line}${DEFS}`, deleted(' and '));
    expect(got.fixes).toEqual(['apart']);
    expect(got.markdown).toBe(`${out}${DEFS}`);
    expect(piecesIn(got.shown)).toEqual(piecesIn(read(`${line}${DEFS}`).doc));
    expect(meaning(read(got.markdown).doc.child(0))).toBe(meaning(got.shown.child(0)));
  });

  it.each([
    ['two footnotes', 'a[^1] and [^x] b\n', 'a[^1][^x] b\n'],
    ['a footnote and a reference', 'a[^1] and [ref] b\n', 'a[^1][ref] b\n'],
    ['a whole reference and another', '[z][ref] and [x] b\n', '[z][ref][x] b\n'],
  ])('stands right against it when nothing is lost by that: %s', (_, line, out) => {
    const defs = `${DEFS}\n[^x]: another\n`;
    expect(edited(`${line}${defs}`, deleted(' and '))).toMatchObject({ markdown: `${out}${defs}`, fixes: [] });
  });
});

describe('a piece kept as written', () => {
  it('is text when nothing defines it', () => {
    const { doc } = read('No [ref] nor[^1] nor [a][b].\n');
    expect(kinds(doc)).toEqual(['paragraph']);
    expect(piecesIn(doc)).toEqual([]);
    expect(doc.textContent).toBe('No [ref] nor[^1] nor [a][b].');
  });

  it('is one where its definition is inside another block', () => {
    const body = 'Uses [ref] and[^1].\n\n> quoted\n>\n> [ref]: https://e.com\n\n- item\n\n  [^1]: note\n\nLast [ref]\n';
    const { doc } = read(body);
    expect(piecesIn(doc)).toEqual(['[ref]', '[^1]', '[ref]']);
    const out = edited(body, typed('Last', ' one'));
    expect(out).toMatchObject({ markdown: body.replace('Last', 'Last one'), fixes: [] });
  });

  it.each([
    ['a relative link over two lines', '- [a\n  b](./a.md)\n'],
    ['a relative image over two lines', '- ![a\n  b](./a.png)\n'],
    ['a titled link over two lines', 'x [a\nb](https://e.com "t")\n'],
    ['a reference over two lines', 'x [a\nb][ref]\n\n[ref]: https://e.com\n'],
    ['one with a control character in it', 'x [a\u0007](https://e.com "t")\n'],
  ])('is not what %s is: its block is kept as written', (_, body) => {
    const { doc, sources } = read(body);
    expect(kinds(doc)[0]).toBe('mdKept');
    expect(writeDocument(doc, sources).markdown).toBe(body);
  });

  it('is no checkbox at the start of an item: `[x]` stays a reference', () => {
    const body = `- a [x] foo\n${DEFS}`;
    const out = edited(body, deleted('a '));
    expect(out).toMatchObject({ markdown: `- &#32;[x] foo\n${DEFS}`, fixes: [] });
    expect(piecesIn(read(out.markdown).doc)).toEqual(['[x]']);
  });

  it('becomes text in a table cell if it has a bare | in it, and only that piece', () => {
    const body = `Move [a|b][ref] here\n\n| h |\n| - |\n| cell[^1] |\n${DEFS}`;
    const out = edited(body, (tr) => {
      const at = placeOf(tr.doc, ' here');
      const piece = tr.doc.nodeAt(at - 1) as PmNode;
      tr.insert(placeOf(tr.doc, 'cell'), piece);
    });
    expect(out.fixes).toEqual(['piece']);
    expect(out.markdown).toContain('| \\[a\\|b\\]\\[ref\\]cell[^1] |');
    expect(piecesIn(out.shown)).toEqual(['[a|b][ref]', '[^1]']);
  });

  it('becomes text beside another that would take part of it as code, and nothing else does', () => {
    const body = `- One [a\`b][ref] here[^1]\n- Two [c\`d][ref]\n${DEFS}`;
    const out = edited(body, (tr) => {
      const at = placeOf(tr.doc, 'Two ') + 4;
      const piece = tr.doc.nodeAt(at) as PmNode;
      tr.insert(placeOf(tr.doc, ' here'), piece);
    });
    expect(out.fixes).toEqual(['piece']);
    expect(out.shown.child(0).type.name).toBe('bulletList');
    expect(piecesIn(out.shown)).toHaveLength(3);
    expect(meaning(read(out.markdown).doc.child(0))).toBe(meaning(out.shown.child(0)));
  });

  it('is never made by pasting', () => {
    const slice = markdownSlice(
      'a[^1] [b][r] [c](https://e.com "t") [d](./d) ![e](./e.png)\n\n[^1]: n\n\n[r]: https://e.com/r',
      schema,
    );
    const doc = schema.node('doc', null, slice?.content);
    expect(piecesIn(doc)).toEqual([]);
  });
});
