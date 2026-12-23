import type { Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it } from 'vitest';
import { applyFixes } from './fixes.ts';
import { markdownSlice } from './paste.ts';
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

/** The raw HTML in a document, each piece as the person sees it. */
function htmlIn(doc: PmNode): string[] {
  const out: string[] = [];
  doc.descendants((n) => {
    if (n.type.name === 'mdHtml') out.push(String(n.attrs.html));
  });
  return out;
}

/** The document with `text` typed at the end of its first text block. */
function typedInFirst(doc: PmNode, text: string): PmNode {
  let end = -1;
  doc.descendants((n, pos) => {
    if (end < 0 && n.isTextblock) end = pos + 1 + n.content.size;
    return end < 0;
  });
  return new Transform(doc).insert(end, schema.text(text)).doc;
}

const html = (text: string) => schema.node('mdHtml', { html: text });
const para = (...nodes: PmNode[]) => schema.node('paragraph', null, nodes);

const LIST = `${Array.from({ length: 30 }, (_, i) => `* item ${i}`).join('\n')}\n* press <kbd>Ctrl</kbd> now\n`;

describe('raw HTML inside a line of text', () => {
  it('leaves the list it is in formatted, and the file is written back byte for byte', () => {
    const { doc, sources } = read(LIST);
    expect(kinds(doc)).toEqual(['bulletList']);
    expect(htmlIn(doc)).toEqual(['<kbd>', '</kbd>']);
    expect(writeDocument(doc, sources).markdown).toBe(LIST);
  });

  it('stays the same HTML when something else in its block is changed', () => {
    const { doc, sources } = read(LIST);
    const out = writeDocument(typedInFirst(doc, '!'), sources);
    expect(out.fixes).toEqual([]);
    expect(out.markdown).toContain('item 0!\n');
    expect(out.markdown).toContain('press <kbd>Ctrl</kbd> now');
  });

  it.each([
    ['a paragraph', 'A <b>word</b> here<br>and there.\n', 'paragraph'],
    ['a heading', '## Title <small>v2</small>\n', 'heading'],
    ['a table', '| a | b |\n| --- | --- |\n| x<br>y | <a title="p\\|q">z</a> |\n', 'table'],
    ['a quote', '> quoted <sup>1</sup>\n', 'blockquote'],
    ['formatting', 'So **bold <i>and</i> more** and [a <b>link</b>](https://e.com/).\n', 'paragraph'],
    ['a comment', 'Text <!-- a note --> after.\n', 'paragraph'],
  ])('is shown in %s, and reads back when the block is written afresh', (_, body, kind) => {
    const { doc } = read(body);
    expect(kinds(doc)).toEqual([kind]);
    expect(htmlIn(doc).length).toBeGreaterThan(0);
    const fresh = writeBlock(doc.child(0), NONE);
    expect(fresh.fixes).toEqual([]);
    expect(meaning(read(fresh.md).doc.child(0))).toBe(meaning(doc.child(0)));
  });

  it.each([
    ['a block of HTML', '<div>x</div>\n'],
    ['a block of HTML in a list', '- a\n- <div>x</div>\n'],
    ['a tag over two lines', 'A <a\nhref="x">link</a>\n'],
  ])('is not what %s is: that is kept as written', (_, body) => {
    const { doc, sources } = read(body);
    expect(kinds(doc)).toEqual(['mdKept']);
    expect(writeDocument(doc, sources).markdown).toBe(body);
  });

  it.each([
    ['at the start of a paragraph', para(html('<div>'), schema.text('x'))],
    ['alone in one', para(html('<br>'))],
    ['after a line break', para(schema.text('a'), schema.node('hardBreak'), html('<div>'), schema.text('x'))],
    ['a comment alone', para(html('<!-- -->'))],
    ['in an item', schema.node('bulletList', null, [schema.node('listItem', null, [para(html('<p>'))])])],
  ])('is still that HTML where it would open a block: %s', (_, node) => {
    const fresh = writeBlock(node, NONE);
    expect(fresh.fixes).toEqual([]);
    const { doc } = read(fresh.md);
    expect(meaning(doc.child(0))).toBe(meaning(node));
  });

  it('becomes text where Markdown can’t hold it, and only that piece', () => {
    const cell = (...nodes: PmNode[]) => schema.node('tableHeader', null, [para(...nodes)]);
    const table = schema.node('table', null, [
      schema.node('tableRow', null, [cell(html('<a title="p|q">')), cell(html('<br>'), schema.text('x'))]),
    ]);
    const fresh = writeBlock(table, NONE);
    expect(htmlIn(fresh.node)).toEqual(['<br>']);
    expect(fresh.node.textContent).toBe('<a title="p|q">x');
    const shown = applyFixes(new Transform(schema.node('doc', null, [table])), fresh.fixes).doc;
    expect(meaning(shown.child(0))).toBe(meaning(fresh.node));
    expect(meaning(read(fresh.md).doc.child(0))).toBe(meaning(fresh.node));
  });

  it('is never made by pasting: pasted Markdown’s HTML is text', () => {
    const slice = markdownSlice('press <kbd>Ctrl</kbd>', schema);
    const doc = schema.node('doc', null, slice?.content);
    expect(htmlIn(doc)).toEqual([]);
    expect(doc.textContent).toBe('press <kbd>Ctrl</kbd>');
  });
});
