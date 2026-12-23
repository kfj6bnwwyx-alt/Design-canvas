// Seeded editing sessions: a document read once, then typed in, formatted, split with Enter, joined, lifted, sunk and
// moved in every kind of container, written after each step with the sources from the first read, and the editor
// brought in line with each write (`fixes.ts`). Writing never throws for a document the schema allows, and the file
// always reads back as what the editor then shows.

import { joinBackward, joinForward, lift, splitBlock, wrapIn } from '@tiptap/pm/commands';
import { Fragment, type Node as PmNode, Slice } from '@tiptap/pm/model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from '@tiptap/pm/schema-list';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { dropPoint, Transform } from '@tiptap/pm/transform';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { parseMarkdownSpans } from '../../shared/markdown.ts';
import { anyEnds, cr, crlf, mixedEnds, REFS } from './corpus.ts';
import { applyFixes, type Fix, isRemoval } from './fixes.ts';
import { isHtmlBlock } from './pieces.ts';
import { readDefined } from './readDefined.ts';
import { editorSchema } from './schema.ts';
import { isBlank, meaning, readDoc, type Sources, sourcesOf, writeDocument } from './sourceDoc.ts';

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const schema = editorSchema();

function seeded(seed: number) {
  let s = seed;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  return { rnd, pick: <T>(a: T[]): T => a[Math.floor(rnd() * a.length)] as T };
}
type Random = ReturnType<typeof seeded>;

const POOL = [
  'Plain paragraph with words.',
  'Para with *em* and **strong** and `code` and [a link](https://e.com/x).',
  '# Heading *one*',
  'Setext\n===',
  '- a\n- b\n  - nested\n  - more\n- c',
  '1. one\n2. two\n   1. sub',
  '- [ ] task\n- [x] done',
  '- [ ] task\n- plain\n- [x] done\n  - sub\n  - [ ] sub task',
  '1. [ ] first\n2. plain\n3. [x] third',
  '* see [a.md](a.md) and [b](../b.md#c)\n* ![i](./i.png "t")\n* [j](javascript:a(1))',
  '| [a](./a) | ![b](b.png) |\n| - | - |\n| **[c](#c)** | [d@e.co](mailto:d@e.co) |',
  '- loose\n\n- list',
  '> quote with **bold**\n>\n> - list in quote\n> > nested quote',
  '    indented code',
  '```js\nconst a = 1;\n```',
  '| a | *b* |\n| :- | -: |\n| `1` | [x](https://e.com) |\n| 3 | 4 |',
  'Hard  \nbreak and\\\nbackslash break',
  '---',
  '「引用」と**「強調」**です',
  'Uses [ref] here.\n\n[ref]: https://e.com/r',
  '- see <kbd>Ctrl</kbd>',
  '- a\n\n  <div>\n    x\n  </div>\n\n  b\n- c',
  '- [ ] t\n\n  <pre>\n  x\n\n  y\n  </pre>\n\n  - in\n- <my-tag>x</my-tag>',
  '> <!-- c -->\n>\n> q\n>\n> - l\n>\n>   <hr>',
  '<https://auto.link> and www.x.com',
  '* one<br>two\n* <b>three</b> four\n* press <kbd>K</kbd>',
  'Text <!-- a note --> and **bold <i>x</i>** end',
  '| <b>h</b> | <a title="p\\|q">x</a> |\n| - | - |\n| a<br>b | c |',
  '* one[^1]\n* two [text][ref] and [ref]\n\n[^1]: note\n\n[ref]: https://e.com/r',
  '> [a](https://e.com "t") and ![b](https://e.com/b.png "t")[^n]\n\n[^n]: a note',
  '| [h][] | [a\\|b][h] |\n| - | - |\n| [h]: x | **[h]** |\n\n[h]: https://e.com/h',
  '2020. a year',
  'snake_case_word and 2*3*4',
];
const CHARS = [
  'a',
  'b',
  ' ',
  '*',
  '_',
  '`',
  '~',
  '#',
  '-',
  '1.',
  '>',
  '|',
  '[',
  ']',
  '(',
  '!',
  '\\',
  '<',
  '」',
  'を',
  ':',
  '.',
];
/** Raw HTML that could be dragged anywhere: some opens a block at a line's start, some can't be in a table cell. */
const HTML = [
  '<br>',
  '<div>',
  '</p>',
  '<!-- -->',
  '<!-- a -->',
  '<a title="p|q">',
  '<b>',
  '<script>',
  '<a href="`*[">',
];
const MARKS = ['bold', 'italic', 'strike', 'code', 'link'];
const markOf = (name: string) =>
  name === 'link' ? schema.marks.link.create({ href: 'https://e.com/l' }) : schema.marks[name as 'bold'].create();

/** Every place text can be typed: inside a text block that isn't Markdown kept as written. */
function caretSpots(doc: PmNode): number[] {
  const out: number[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name !== 'mdKept') for (let i = 0; i <= node.content.size; i++) out.push(pos + 1 + i);
    return false;
  });
  return out;
}

type Command = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;
const { listItem, taskItem, blockquote, bulletList, taskList } = schema.nodes;
/** What keys and toolbar buttons do, by ProseMirror's own commands. */
const COMMANDS: Command[] = [
  splitBlock,
  splitListItem(listItem),
  splitListItem(taskItem),
  joinBackward,
  joinForward,
  lift,
  liftListItem(listItem),
  liftListItem(taskItem),
  sinkListItem(listItem),
  sinkListItem(taskItem),
  wrapIn(blockquote),
  wrapInList(bulletList),
  wrapInList(taskList),
];

const BLOCKS = ['<div>x</div>', '<div>\n  x\n</div>', '<pre>\na\n\n  b\n</pre>', '<!-- c -->', '<my-tag>', '</p>'];

/** A block of HTML let go of near a place, from the document or another one of the kind, as a drop puts it. */
function blockDragged(r: Random, state: EditorState, at: number, run: (tr: Transaction) => void) {
  const held: number[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'mdHtml') held.push(pos);
  });
  const { tr } = state;
  let block = schema.nodes.mdHtml.create({ md: r.pick(BLOCKS) });
  if (held.length && r.rnd() < 0.7) {
    const from = r.pick(held);
    block = state.doc.nodeAt(from) as PmNode;
    tr.delete(from, from + 1);
  }
  const near = tr.mapping.map(at);
  const drop = dropPoint(tr.doc, near, new Slice(Fragment.from(block), 0, 0)) ?? near;
  run(tr.replaceRangeWith(drop, drop, block));
}

/** A step a person could take, applied to the state; null if it did nothing. */
function step(r: Random, state: EditorState): EditorState | null {
  const spots = caretSpots(state.doc);
  if (!spots.length) return null;
  const at = r.pick(spots);
  const caret = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
  const kind = r.pick([
    'type',
    'type',
    'mark',
    'command',
    'command',
    'command',
    'break',
    'delete',
    'move',
    'html',
    'block',
    'ref',
    'ref',
  ]);
  let next: EditorState | null = null;
  const run = (tr: Transaction) => {
    next = caret.apply(tr);
  };
  try {
    if (kind === 'type') run(caret.tr.insertText(r.pick(CHARS)));
    else if (kind === 'break') run(caret.tr.replaceSelectionWith(schema.nodes.hardBreak.create()));
    else if (kind === 'html') run(caret.tr.replaceSelectionWith(schema.nodes.mdPiece.create({ md: r.pick(HTML) })));
    else if (kind === 'block') blockDragged(r, caret, at, run);
    else if (kind === 'ref') run(caret.tr.replaceSelectionWith(schema.nodes.mdPiece.create(r.pick(REFS))));
    else if (kind === 'mark') {
      const end = Math.min(at + 1 + Math.floor(r.rnd() * 6), caret.doc.resolve(at).end());
      if (end > at) run(caret.tr.addMark(at, end, markOf(r.pick(MARKS))));
    } else if (kind === 'delete') {
      const end = Math.min(caret.doc.content.size, at + 1 + Math.floor(r.rnd() * 3));
      run(caret.tr.delete(at, end));
    } else if (kind === 'move' && caret.doc.childCount > 1) {
      const kids = caret.doc.content.content.slice();
      const [moved] = kids.splice(Math.floor(r.rnd() * kids.length), 1);
      kids.splice(Math.floor(r.rnd() * (kids.length + 1)), 0, moved as PmNode);
      run(caret.tr.replaceWith(0, caret.doc.content.size, Fragment.from(kids)));
    } else r.pick(COMMANDS)(caret, run);
  } catch {
    return null;
  }
  return next;
}

interface Shown {
  node: PmNode;
  kept: string | null;
}
interface Got {
  text: string;
  node: PmNode;
}

/** Why one block read back isn't the block shown, or null. */
function blockFault(w: Shown, g: Got): string | null {
  if (w.node.type.name === 'mdKept') {
    const text = w.kept ?? w.node.textContent;
    return g.text.startsWith(text) ? null : `kept ${JSON.stringify(text)} became ${JSON.stringify(g.text)}`;
  }
  // A block of HTML dropped at the top is that HTML, which opens there as Markdown kept as written.
  if (isHtmlBlock(w.node)) return g.text === w.node.attrs.md ? null : `HTML saved as ${JSON.stringify(g.text)}`;
  if (g.node.type.name === 'mdKept' && w.kept === null) return `written ${JSON.stringify(g.text)} opens as kept`;
  if (meaning(g.node) !== meaning(w.node) && g.text !== w.kept)
    return `${JSON.stringify(w.node.toString())} saved as ${JSON.stringify(g.text)}`;
  return null;
}

/** Why the written Markdown isn't what the editor shows, or null. */
function fault(md: string, shown: PmNode, sources: Sources): string | null {
  if (!parseMarkdownSpans(md)) return 'its blocks overlap, or it can’t be read';
  const back = readDefined(md, [shown]);
  if (!back) return 'not read';
  const got: Got[] = back.sources.map((s, i) => ({ text: s.text, node: back.doc.child(i) }));
  const want: Shown[] = [];
  shown.forEach((node) => {
    const kept = (sources.byNode.get(node) ?? sources.byContent.get(JSON.stringify(node.toJSON())))?.text ?? null;
    // Typed into, a kept block is its Markdown, which can say several blocks (a blank line came into it).
    if (kept === null && node.type.name === 'mdKept') {
      for (const { text } of readDoc(node.textContent, schema)?.sources ?? []) want.push({ node, kept: text });
    } else if (kept !== null || !isBlank(node)) want.push({ node, kept });
  });
  if (got.length !== want.length) return `${got.length} blocks, not ${want.length}`;
  for (const [j, w] of want.entries()) {
    const why = blockFault(w, got[j] as Got);
    if (why) return why;
  }
  return null;
}

/** Each block the last resort made plain text (`flattened`): a writer bug to look at, as the block was. */
const flats: string[] = [];

/** The blocks made plain text by these fixes, as they were before. */
function flatShapes(doc: PmNode, fixes: Fix[]): string[] {
  const out: string[] = [];
  let shift = 0;
  for (const fix of fixes) {
    if (!isRemoval(fix) && fix.flat)
      out.push(
        doc
          .nodeAt(fix.from - shift)
          ?.toString()
          .slice(0, 300) ?? '?',
      );
    // Later fixes are in the document as earlier ones left it.
    if (!isRemoval(fix)) shift += fix.node.nodeSize - (fix.to - fix.from);
  }
  return out;
}

const WITH_ENDS = { lf: (md: string) => md, crlf, cr, mixed: mixedEnds, any: anyEnds };
type Ends = keyof typeof WITH_ENDS;

/** A fault in the line endings: a carriage return alone where none was, or with all of one kind in, another. */
function endsFault(md: string, ends: Ends): string | null {
  if (ends === 'cr') return md.includes('\n') ? 'a line ending that is not CR' : null;
  if (ends !== 'any' && /\r(?!\n)/.test(md)) return 'a carriage return alone';
  return ends === 'crlf' && /(?<!\r)\n/.test(md) ? 'a line ending that is not CR LF' : null;
}

/** One session: what went wrong, if anything. */
function session(r: Random, steps: number, ends: Ends = 'lf'): string | null {
  const plain = `${Array.from({ length: 2 + Math.floor(r.rnd() * 4) }, () => r.pick(POOL)).join('\n\n')}\n`;
  const body = WITH_ENDS[ends](plain, r.rnd);
  const read = readDoc(body, schema);
  if (!read) return `not read: ${JSON.stringify(body)}`;
  const sources = sourcesOf(read.doc, read);
  let state = EditorState.create({ doc: read.doc, schema });
  for (let i = 0; i < steps; i++) {
    const next = step(r, state);
    if (!next || next.doc.eq(state.doc)) continue;
    let written: ReturnType<typeof writeDocument>;
    try {
      written = writeDocument(next.doc, sources);
    } catch (e) {
      return `threw ${e} on ${next.doc.toString()}`;
    }
    flats.push(...flatShapes(next.doc, written.fixes));
    const shown = applyFixes(new Transform(next.doc), written.fixes).doc;
    state = EditorState.create({ doc: shown, schema });
    const why = fault(written.markdown, shown, sources) ?? endsFault(written.markdown, ends);
    if (why) return `${why}\n  body=${JSON.stringify(body)}\n  out=${JSON.stringify(written.markdown)}`;
  }
  return null;
}

describe('editing sessions', () => {
  it.each([1, 2, 3])(
    'never fail to write, and the file always reads back as what the editor shows (seed %i)',
    (seed) => {
      const r = seeded(seed);
      const faults: string[] = [];
      for (let k = 0; k < 150; k++) {
        const why = session(r, 30);
        if (why) faults.push(why);
      }
      expect(faults.slice(0, 3)).toEqual([]);
      expect(flats.slice(0, 5)).toEqual([]);
    },
  );
});

describe('editing sessions in a document with Windows, old Mac or mixed line endings', () => {
  it.each([
    [4, 'crlf'],
    [5, 'mixed'],
    [6, 'cr'],
    [7, 'any'],
  ] as const)('never fail to write, and the file reads back as what the editor shows (seed %i, %s)', (seed, ends) => {
    const r = seeded(seed);
    const faults: string[] = [];
    for (let k = 0; k < 150; k++) {
      const why = session(r, 30, ends);
      if (why) faults.push(why);
    }
    expect(faults.slice(0, 3)).toEqual([]);
  });
});
