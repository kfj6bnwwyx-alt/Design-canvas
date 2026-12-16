import { splitBlock } from '@tiptap/pm/commands';
import { history, redo, undo } from '@tiptap/pm/history';
import { Fragment, type Node as PmNode, Slice } from '@tiptap/pm/model';
import { splitListItem } from '@tiptap/pm/schema-list';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { autoLinkPlugin } from './autoLink.ts';
import { editorSchema } from './schema.ts';
import { readDoc, sourcesOf, writeDoc } from './sourceDoc.ts';

const schema = editorSchema();

/** A state over the document, the caret at the end of its first textblock, with the plugin and undo. */
function over(doc: PmNode): EditorState {
  const base = EditorState.create({ doc, plugins: [history(), autoLinkPlugin()] });
  let end = 1;
  doc.descendants((node, pos) => {
    if (node.isTextblock && end === 1) end = pos + 1 + node.content.size;
    return end === 1;
  });
  return base.apply(base.tr.setSelection(TextSelection.create(doc, end)));
}

/** A paragraph of the text (no Markdown in it), the caret at its end. */
const start = (text: string): EditorState =>
  over(schema.node('doc', null, [schema.node('paragraph', null, text ? [schema.text(text)] : [])]));

/** A document read from Markdown, the caret at the end of its first block. */
function startMd(body: string): EditorState {
  const read = readDoc(body, schema);
  if (!read) throw new Error('not read');
  return over(read.doc);
}

type Command = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;
function run(state: EditorState, command: Command): EditorState {
  let next = state;
  command(state, (tr) => {
    next = state.apply(tr);
  });
  return next;
}

/** Typed a character at a time, as a person does. */
function type(state: EditorState, text: string): EditorState {
  let now = state;
  for (const ch of text) now = now.apply(now.tr.insertText(ch));
  return now;
}

const paste = (state: EditorState, text: string): EditorState =>
  state.apply(state.tr.replaceSelection(new Slice(Fragment.from(schema.text(text)), 0, 0)).setMeta('uiEvent', 'paste'));

/** The text of the first block, each run of one link as `[text](href)`. */
function shown(state: EditorState): string {
  let out = '';
  state.doc.firstChild?.forEach((node: PmNode) => {
    const href = node.marks.find((m) => m.type.name === 'link')?.attrs.href;
    out += href ? `[${node.text}](${href})` : (node.text ?? '');
  });
  return out;
}

const undoOnce = (state: EditorState): EditorState => run(state, undo);

describe('an address typed in text', () => {
  it('becomes a link when a space is typed after it, and not before', () => {
    const typing = type(start('See '), 'https://example.com/a');
    expect(shown(typing)).toBe('See https://example.com/a');
    expect(shown(type(typing, ' '))).toBe('See [https://example.com/a](https://example.com/a) ');
  });

  it('leaves out what an address does not end with, as the writer does', () => {
    expect(shown(type(start(''), 'go to https://example.com/a?b=c. '))).toBe(
      'go to [https://example.com/a?b=c](https://example.com/a?b=c). ',
    );
    expect(shown(type(start(''), '(see https://example.com/x) '))).toBe(
      '(see [https://example.com/x](https://example.com/x)) ',
    );
  });

  it('makes a `www.` address a link to http', () => {
    expect(shown(type(start(''), 'at www.example.com now'))).toBe('at [www.example.com](http://www.example.com/) now');
  });

  it('becomes a link at Enter, in a paragraph and in a list item', () => {
    const typed = type(start(''), 'https://example.com/a');
    expect(shown(run(typed, splitBlock))).toBe('[https://example.com/a](https://example.com/a)');
    const item = type(startMd('- a'), ' https://example.com/b');
    const split = run(item, splitListItem(schema.nodes.listItem as never));
    expect(split.doc.firstChild?.firstChild?.firstChild?.textContent).toBe('a https://example.com/b');
    let marks = 0;
    split.doc.descendants((n) => {
      if (n.marks.some((m) => m.type.name === 'link')) marks++;
    });
    expect(marks).toBe(1);
  });

  it('becomes a link at the end of a paste, and wherever one is in it', () => {
    expect(shown(paste(start('Hi '), 'https://example.com/a'))).toBe(
      'Hi [https://example.com/a](https://example.com/a)',
    );
    expect(shown(paste(start(''), 'a https://x.org/1 and www.y.org end'))).toBe(
      'a [https://x.org/1](https://x.org/1) and [www.y.org](http://www.y.org/) end',
    );
  });

  it('is not made a link when it is not one the file would read as a link', () => {
    for (const text of ['write to a@b.co ', 'https:// ', 'www. ', 'www.~ ', 'mailto:a@b.co ', 'ftp://x.org/a ']) {
      expect(shown(type(start(''), text)), text).toBe(text);
    }
  });

  it('is not made a link in code, or when it is one already', () => {
    const code = over(
      schema.node('doc', null, [
        schema.node('paragraph', null, [schema.text('https://a.com', [schema.marks.code.create()])]),
      ]),
    );
    expect(JSON.stringify(type(code, ' ').doc.toJSON())).not.toContain('"link"');
    const fenced = startMd('```\nhttps://a.com\n```');
    const inCode = fenced.apply(fenced.tr.setSelection(TextSelection.create(fenced.doc, 1 + 'https://a.com'.length)));
    expect(JSON.stringify(type(inCode, ' ').doc.toJSON())).not.toContain('"link"');
    expect(JSON.stringify(run(inCode, splitBlock).doc.toJSON())).not.toContain('"link"');
    const linked = startMd('[https://a.com](https://a.com/x)');
    expect(shown(type(linked, ' '))).toBe('[https://a.com](https://a.com/x) ');
  });

  it('is its own step for undo: undo takes off the link and leaves the text, then the space', () => {
    const linked = type(start(''), 'see https://example.com/a ');
    const first = undoOnce(linked);
    expect(shown(first)).toBe('see https://example.com/a ');
    // Then what was typed, which undo takes back together.
    expect(shown(undoOnce(first))).toBe('');
  });

  it('stays text once the link is taken off: typing on does not make it a link again', () => {
    const undone = undoOnce(type(start(''), 'see https://example.com/a '));
    const on = type(undone, 'and more ');
    expect(shown(on)).toBe('see https://example.com/a and more ');
    expect(JSON.stringify(on.doc.toJSON())).not.toContain('"link"');
    // Nor by Enter after it, nor by a paste next to it.
    const typed = type(undone, 'x');
    expect(JSON.stringify(run(typed, splitBlock).doc.toJSON())).not.toContain('"link"');
    expect(JSON.stringify(paste(undone, ' and www.y.org').doc.toJSON())).toContain('http://www.y.org/');
    expect(JSON.stringify(paste(undone, ' and www.y.org').doc.toJSON()).match(/"link"/g)?.length).toBe(1);
  });

  it('is linked again for another address, and for the same one typed anew', () => {
    const undone = undoOnce(type(start(''), 'see https://example.com/a '));
    const another = type(undone, 'https://example.org/b ');
    expect(shown(another)).toBe('see https://example.com/a [https://example.org/b](https://example.org/b) ');
  });

  it('is written as it always was: a link, since Markdown has no other way to say it', () => {
    const read = readDoc('x\n', schema);
    const undone = undoOnce(type(start(''), 'see https://example.com/a '));
    const sources = sourcesOf(read?.doc as PmNode, read as NonNullable<typeof read>);
    expect(writeDoc(undone.doc, sources)).toBe('see <https://example.com/a>\n');
    expect(writeDoc(type(start(''), 'see https://example.com/a ').doc, sources)).toBe('see <https://example.com/a>\n');
  });

  it('is not linked when the key is not a space or Enter, or by what undo and redo do', () => {
    expect(shown(type(start(''), 'https://example.com/a,'))).toBe('https://example.com/a,');
    const linked = type(start(''), 'https://example.com/a ');
    const back = undoOnce(undoOnce(linked));
    expect(shown(back)).toBe('');
    // Redo brings back what was typed, and then the link, which is a step of its own.
    expect(shown(run(back, redo))).toBe('https://example.com/a ');
    expect(shown(run(run(back, redo), redo))).toBe('[https://example.com/a](https://example.com/a) ');
  });
});
