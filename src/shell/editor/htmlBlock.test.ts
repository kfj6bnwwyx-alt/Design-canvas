import type { Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { crlf } from './corpus.ts';
import { flattened } from './fresh.ts';
import { editorSchema } from './schema.ts';
import { readDoc, sourcesOf, writeDocument } from './sourceDoc.ts';

// A block of raw HTML in a list item or a quote is a block of its own there (`mdHtml`), so the list stays formatted.

const schema = editorSchema();

function read(body: string) {
  const r = readDoc(body, schema);
  if (!r) throw new Error('not read');
  return { doc: r.doc, sources: sourcesOf(r.doc, r) };
}
const kinds = (doc: PmNode) => doc.content.content.map((n) => n.type.name);
function htmlIn(doc: PmNode): string[] {
  const out: string[] = [];
  doc.descendants((n) => {
    if (n.type.name === 'mdHtml') out.push(String(n.attrs.md));
  });
  return out;
}

/** The body with `!` typed at the end of the text `word`, as it's then written. */
function typedAfter(body: string, word: string) {
  const { doc, sources } = read(body);
  let end = -1;
  doc.descendants((n, pos) => {
    if (n.isText && n.text === word) end = pos + word.length;
  });
  return writeDocument(new Transform(doc).insert(end, schema.text('!')).doc, sources);
}

const DETAILS = '<details>\n    <summary>More</summary>\n  <p>x &amp; y</p>\n</details>';
const within = (html: string, by: string) => html.replaceAll('\n', `\n${by}`);
const LIST = `- one\n- two\n\n  ${within(DETAILS, '  ')}\n\n  after it\n- three\n`;

describe('a block of raw HTML in a list or a quote', () => {
  it('leaves the list formatted, and the file is written back byte for byte', () => {
    for (const body of [LIST, crlf(LIST)]) {
      const { doc, sources } = read(body);
      expect(kinds(doc)).toEqual(['bulletList']);
      expect(htmlIn(doc)).toEqual([DETAILS]);
      expect(writeDocument(doc, sources).markdown).toBe(body);
    }
  });

  it('is the same characters when something else in the list is changed', () => {
    const out = typedAfter(LIST, 'three');
    expect(out.fixes).toEqual([]);
    expect(out.markdown).toBe(LIST.replace('three', 'three!'));
  });

  it.each([
    ['first in an item', '- <div>x</div>\n- b\n', '- <div>x</div>\n- b!\n'],
    ['before a list in its item', '- a\n\n  <div>x</div>\n\n  - in\n- b\n', '- a\n\n  <div>x</div>\n\n  - in\n- b!\n'],
    ['below a task', '- [ ] a\n\n  <div>x</div>\n- b\n', '- [ ] a\n\n  <div>x</div>\n- b!\n'],
    ['of a tag of the page’s own', '1. a\n\n   <my-tag>\n   x\n   </my-tag>\n2. b\n', null],
    ['with blank lines in it', '- a\n\n  <pre>\n  x\n\n    y\n  </pre>\n- b\n', null],
    ['a comment', '- a\n\n  <!-- one\n\n  two -->\n- b\n', null],
    ['in a quote', '> a\n>\n> <div>\n> x\n> </div>\n>\n> b\n', null],
    ['in a list in a quote', '> - a\n>\n>   <div>x</div>\n> - b\n', null],
  ])('stays as it is when text beside it is typed into: %s', (_, body, out) => {
    expect(kinds(read(body).doc)).not.toContain('mdKept');
    const written = typedAfter(body, 'b');
    expect(written.fixes).toEqual([]);
    expect(written.markdown).toBe(out ?? body.replace(/b\n$/, 'b!\n'));
  });

  it.each([
    ['never closed', '- a\n\n  <!-- open\n- b\n'],
    ['with a line of spaces', '- a\n\n  <pre>\n     \n  </pre>\n- b\n'],
    ['with spaces at its end', '- a\n\n  <div>x</div>  \n- b\n'],
    ['the line that keeps blocks apart', '- a\n\n  <!-- -->\n- b\n'],
    ['with a control character', '- a\n\n  <div>\u0007</div>\n- b\n'],
  ])('keeps its whole list as written where it can’t be certain: %s', (_, body) => {
    const { doc, sources } = read(body);
    expect(kinds(doc)).toEqual(['mdKept']);
    expect(writeDocument(doc, sources).markdown).toBe(body);
  });

  it('is still that HTML when its item is lifted out to the top, where it’s edited as text once opened again', () => {
    const { doc, sources } = read('- a\n\n  <div>x</div>\n\ntext\n');
    const block = doc.child(0).child(0).child(1);
    const out = writeDocument(new Transform(doc).insert(0, block).doc, sources).markdown;
    expect(out).toBe('<div>x</div>\n\n- a\n\n  <div>x</div>\n\ntext\n');
    expect(kinds(read(out).doc)).toEqual(['mdKept', 'bulletList', 'paragraph']);
  });

  it('keeps its characters if its list is made plain text, and a table cell can’t hold it', () => {
    const { doc } = read('- a\n\n  <div>\n  x\n  </div>\n');
    expect(flattened(doc.child(0), { before: null, after: null })?.node.textContent).toBe('a<div>x</div>');
    const block = doc.child(0).child(0).child(1);
    expect(() => schema.node('tableCell', null, [block]).check()).toThrow();
  });
});
