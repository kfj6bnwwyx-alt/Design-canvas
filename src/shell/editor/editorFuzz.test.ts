// @vitest-environment happy-dom
// Seeded editing sessions in a real Tiptap editor with the canvas's extensions: its keymaps (Enter, Backspace, Delete,
// Tab, the mark keys, Enter in a cell), input rules typed a key at a time, select-all and a mark, deletes across
// blocks, Markdown and HTML pasted, undo and redo, blocks moved, and the document replaced from elsewhere. After each
// step the document is written as `useRichEditor` writes it and brought in line; writing never throws, bringing it in
// line once is enough, and the file reads back as what's shown. The last resort (a block made plain text) is counted:
// each time it fires is a writer bug.

import { Editor } from '@tiptap/core';
import { Fragment, type Node as PmNode, Slice } from '@tiptap/pm/model';
import { AllSelection } from '@tiptap/pm/state';
import { dropPoint } from '@tiptap/pm/transform';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { hasStray } from './cleanText.ts';
import { REFS } from './corpus.ts';
import { editorExtensions } from './extensions.ts';
import { applyFixes, type Fix, isRemoval } from './fixes.ts';
import { FORMATS } from './formatting.ts';
import { cleanPastedHtml, markdownSlice } from './paste.ts';
import { isHtmlBlock, isPiece } from './pieces.ts';
import { readDefined } from './readDefined.ts';
import { isBlank, meaning, type ReadDoc, readDoc, type Sources, sourcesOf, writeDocument } from './sourceDoc.ts';
import { addColumn, alignColumn, moveColumn, moveRow, removeColumn, removeRow } from './tableControls.ts';

function seeded(seed: number) {
  let s = seed;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  return { rnd, pick: <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)] as T };
}
type Random = ReturnType<typeof seeded>;

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const ESC = String.fromCharCode(0x1b);
const BELL = String.fromCharCode(0x7);
const BOM = String.fromCharCode(0xfeff);

const POOL = [
  'Para one with a@b.com and www.x.com and <https://auto.example>.',
  'Mail [me](mailto:me@x.org) or *x@y.com*.',
  '# Title',
  '1. one\n2. two\n\n   5. continued',
  '- [ ] t1\n- [x] t2\n  - sub',
  '- [ ] task\n- plain\n- [x] done\n  - sub\n  - [ ] sub task',
  '1. [ ] first\n2. plain\n3. [x] third',
  '* see [a.md](a.md) and [b](../b.md#c)\n* ![i](./i.png "t")\n* [j](javascript:a(1))',
  '| [a](./a) | ![b](b.png) |\n| - | - |\n| **[c](#c)** | [d@e.co](mailto:d@e.co) |',
  '> q **b**\n>\n> 1. in\n> 2. quote',
  '| h1 | h2 |\n| --- | :-: |\n| a@b.com | `c` |',
  '```\ncode\n```',
  '---',
  'Text with \\* and snake_case.',
  '- a\n\n- loose b',
  'Line  \nbreak',
  '<div>html</div>',
  '[ref]\n\n[ref]: https://e.com',
  'Note[^1]\n\n[^1]: foot',
  '3. starts at three\n4. four',
  '- a\n\n  <div>\n    x\n  </div>\n\n  b\n- c',
  '1. <my-tag>x</my-tag>\n2. [ ] t\n\n   <pre>\n   x\n\n   y\n   </pre>\n\n   - in',
  '> <!-- c -->\n>\n> q\n>\n> - l\n>\n>   <hr>',
  '* one<br>two\n* <b>three</b> four\n* press <kbd>K</kbd>',
  'Text <!-- a note --> and **bold <i>x</i>** end',
  '| <b>h</b> | <a title="p\\|q">x</a> |\n| - | - |\n| a<br>b | c |',
  '* one[^1]\n* two [text][ref] and [ref]\n\n[^1]: note\n\n[ref]: https://e.com/r',
  '> [a](https://e.com "t") and ![b](https://e.com/b.png "t")[^n]\n\n[^n]: a note',
  '| [h][] | [a\\|b][h] |\n| - | - |\n| [h]: x | **[h]** |\n\n[h]: https://e.com/h',
  // Blocks with what the editor takes out as it opens them (`cleanText.ts`), and twins of them without it.
  `a${ESC}b`,
  'ab',
  `Hello${BOM} world`,
  'Hello world',
  `- x${BELL}\n- y`,
  '- x\n- y',
  `\`\`\`\nx${BELL}\n\`\`\``,
];
const PASTE_MD = [
  '**bold** text',
  '- x\n- y',
  '1. a\n2. b',
  '> quoted',
  '# H',
  '| a | b |\n| - | - |\n| 1 | 2 |',
  'a@b.com_ **x**',
  'line1\nline2',
  '```\nc\n```',
  '- [ ] t',
];
const PASTE_HTML = [
  '<p>one</p><p>two</p>',
  '<ul><li>a</li><li><p>b</p><p></p></li></ul>',
  '<b>x</b>y<i>z</i>',
  '<table><tr><td>a<br>b</td><td><p>c</p><p>d</p></td></tr></table>',
  '<blockquote><p></p></blockquote>',
  '<ol start="4"><li>x</li></ol>',
  '<a href="javascript:alert(1)">bad</a> <a href="mailto:a@b.c">m</a>',
  '<h2>h</h2><hr>',
];
// Addresses are typed whole and finished by a space or Enter later (`autoLink.ts`), as one is pasted.
const ADDRESSES = [
  'https://e.com/a_b',
  'www.x.org/q?a=1.',
  'http://e.com/(a)',
  'https://e.com/x*y*',
  'see https://e.com/a,',
];
const TYPED = [
  ...['a', ' ', '*', '_', '@', '.', '`', '~', '|', '#', '-', '1', '>', '[', ']', 'x@y.com', 'www.', '<'],
  ...[' ', ' ', ' ', ...ADDRESSES],
];
const RULES = ['- ', '1. ', '> ', '```', '---', '# ', '[ ] ', '**b** ', '*i* ', '`c` ', '~~s~~ '];
const KEYS = [
  'Enter',
  'Enter',
  'Shift-Enter',
  'Backspace',
  'Backspace',
  'Delete',
  'Tab',
  'Shift-Tab',
  'Mod-b',
  'Mod-i',
  'Mod-e',
];
/** What the table controls do: a column added or deleted, a row or column moved, one aligned each way or not at all. */
const TABLE_STEPS = [
  addColumn,
  addColumn,
  removeColumn,
  removeRow,
  moveRow(1),
  moveRow(-1),
  moveColumn(1),
  moveColumn(-1),
  alignColumn('left'),
  alignColumn('center'),
  alignColumn('right'),
  alignColumn(null),
];
/** The toolbar's buttons that make a list of one kind or another, or a quote. */
const LIST_FORMATS = FORMATS.filter((f) => /list|Quote|Task/.test(f.name));
const MARK_KEYS = ['Mod-b', 'Mod-i', 'Mod-e', 'Mod-Shift-s'];

/** Every place a caret can be: inside a text block. */
function caretSpots(doc: PmNode): number[] {
  const out: number[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    for (let i = 0; i <= node.content.size; i++) out.push(pos + 1 + i);
    return false;
  });
  return out;
}

/** Typed a key at a time, through the input rules, as the browser would. */
function typeKeys(ed: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = ed.state.selection;
    const done = ed.view.someProp('handleTextInput', (f) => f(ed.view, from, to, ch, () => ed.state.tr));
    if (!done) ed.view.dispatch(ed.state.tr.insertText(ch, from, to));
  }
}

/** A range between two caret spots, in order. */
function range(r: Random, spots: number[]) {
  const a = r.pick(spots);
  const b = r.pick(spots);
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

/** A block moved to another place among the top-level blocks. */
function move(r: Random, ed: Editor) {
  const doc = ed.state.doc;
  if (doc.childCount < 2) return;
  const i = Math.floor(r.rnd() * doc.childCount);
  let from = 0;
  for (let j = 0; j < i; j++) from += doc.child(j).nodeSize;
  const node = doc.child(i);
  const tr = ed.state.tr.delete(from, from + node.nodeSize);
  const j = Math.floor(r.rnd() * (tr.doc.childCount + 1));
  let to = 0;
  for (let x = 0; x < j; x++) to += tr.doc.child(x).nodeSize;
  ed.view.dispatch(tr.insert(to, node));
}

/** A piece kept as written put somewhere: one from the document, dragged, or one there was. */
function dragged(r: Random, ed: Editor, spots: number[]) {
  const pieces: number[] = [];
  ed.state.doc.descendants((node, pos) => {
    if (isPiece(node) || isHtmlBlock(node)) pieces.push(pos);
  });
  const { tr, schema } = ed.state;
  const to = r.pick(spots);
  if (!pieces.length || r.rnd() < 0.3) return tr.insert(to, schema.nodes.mdPiece.create(r.pick(REFS)));
  const from = r.pick(pieces);
  const piece = ed.state.doc.nodeAt(from) as PmNode;
  tr.delete(from, from + 1);
  const at = tr.mapping.map(to);
  if (isPiece(piece)) return tr.insert(at, piece);
  // A block of HTML lands where a drop puts a block.
  const drop = dropPoint(tr.doc, at, new Slice(Fragment.from(piece), 0, 0)) ?? at;
  return tr.replaceRangeWith(drop, drop, piece);
}

interface Session {
  ed: Editor;
  sources: Sources;
}

/** The document replaced from elsewhere, as `useRichEditor` does when the file changes on disk. */
function replace(r: Random, s: Session) {
  const read = readDoc(`${r.pick(POOL)}\n\n${r.pick(POOL)}\n`, s.ed.schema) as ReadDoc;
  const tr = s.ed.state.tr.replaceWith(0, s.ed.state.doc.content.size, read.doc.content);
  s.ed.view.dispatch(tr.setMeta('addToHistory', false));
  s.sources = sourcesOf(s.ed.state.doc, read);
}

function pasteMarkdown(r: Random, ed: Editor, spots: number[]) {
  ed.commands.setTextSelection(r.rnd() < 0.3 ? range(r, spots) : r.pick(spots));
  if (ed.state.selection.$from.parent.type.spec.code) return;
  const slice = markdownSlice(r.pick(PASTE_MD), ed.schema);
  if (slice) ed.view.dispatch(ed.state.tr.replaceSelection(slice));
}

/** One of the toolbar's list buttons, or its quote. */
function pressList(r: Random, ed: Editor, spots: number[]) {
  ed.commands.setTextSelection(r.rnd() < 0.3 ? range(r, spots) : r.pick(spots));
  r.pick(LIST_FORMATS).run(ed);
}

const undoOrRedo = (r: Random, ed: Editor) => (r.rnd() < 0.7 ? ed.commands.undo : ed.commands.redo)();

/** One step a person could take; its name, for the log. */
function step(r: Random, s: Session): string {
  const { ed } = s;
  const spots = caretSpots(ed.state.doc);
  const kind = r.pick([
    'type',
    'type',
    'key',
    'key',
    'key',
    'rule',
    'cut',
    'all',
    'paste',
    'html',
    'move',
    'replace',
    'mark',
    'drag',
    'drag',
    'undo',
    'table',
    'table',
    'format',
    'format',
  ]);
  if (kind === 'type') {
    ed.commands.setTextSelection(r.pick(spots));
    ed.view.dispatch(ed.state.tr.insertText(r.pick(TYPED)));
  } else if (kind === 'key') {
    ed.commands.setTextSelection(r.pick(spots));
    ed.commands.keyboardShortcut(r.pick(KEYS));
  } else if (kind === 'rule') {
    ed.commands.setTextSelection(r.pick(spots));
    typeKeys(ed, r.pick(RULES));
  } else if (kind === 'cut') {
    ed.commands.setTextSelection(range(r, spots));
    ed.commands.keyboardShortcut(r.pick(['Backspace', 'Delete', 'Enter']));
  } else if (kind === 'all') {
    ed.view.dispatch(ed.state.tr.setSelection(new AllSelection(ed.state.doc)));
    ed.commands.keyboardShortcut(r.pick(MARK_KEYS));
  } else if (kind === 'mark') {
    ed.commands.setTextSelection(range(r, spots));
    ed.commands.keyboardShortcut(r.pick(MARK_KEYS));
  } else if (kind === 'paste') pasteMarkdown(r, ed, spots);
  else if (kind === 'html') {
    ed.commands.setTextSelection(r.pick(spots));
    ed.view.pasteHTML(r.pick(PASTE_HTML));
  } else if (kind === 'table') {
    // Where there's no table the command does nothing, as a button isn't there.
    ed.commands.setTextSelection(r.pick(spots));
    r.pick(TABLE_STEPS)(ed.state, ed.view.dispatch);
  } else if (kind === 'format') pressList(r, ed, spots);
  else if (kind === 'move') move(r, ed);
  else if (kind === 'replace' && r.rnd() < 0.3) replace(r, s);
  else if (kind === 'drag') ed.view.dispatch(dragged(r, ed, spots));
  else if (kind === 'undo') undoOrRedo(r, ed);
  return kind;
}

interface Shown {
  node: PmNode;
  /** The text it was read from, if nobody changed it; for a block kept as written and typed into, that text. */
  kept: string | null;
  typed: boolean;
}

/** The blocks shown that are written, with what each was read from. */
function shownBlocks(shown: PmNode, sources: Sources): Shown[] {
  const out: Shown[] = [];
  shown.forEach((node) => {
    const kept = (sources.byNode.get(node) ?? sources.byContent.get(JSON.stringify(node.toJSON())))?.text ?? null;
    const typed = kept === null && node.type.name === 'mdKept';
    if (typed ? node.textContent.trim() !== '' : kept !== null || !isBlank(node)) {
      out.push({ node, kept: typed ? node.textContent.trim() : kept, typed });
    }
  });
  return out;
}

/** How many blocks read back from `at` a kept block typed into is: they're its text, as written. */
function typedSpan(back: ReadDoc, at: number, text: string): number {
  let acc = back.sources[at]?.text ?? '';
  let n = 1;
  while (acc.trim() !== text && at + n < back.sources.length) {
    const next = back.sources[at + n] as ReadDoc['sources'][number];
    if (!text.startsWith(`${acc}${next.lead}`.trimStart())) break;
    acc += next.lead + next.text;
    n++;
  }
  // What runs on unclosed is closed when a block follows: its closing line comes after the text.
  const found = acc.trimStart();
  const closedAfter = found.startsWith(text) && /^[ \t]*\n[^\n]+$/.test(found.slice(text.length));
  return found.trimEnd() === text || closedAfter ? n : 0;
}

/** Why one block read back isn't the block shown, or null. */
function blockFault(w: Shown, got: PmNode, text: string): string | null {
  if (w.kept !== null) {
    return text === w.kept || meaning(got) === meaning(w.node)
      ? null
      : `kept ${JSON.stringify(w.kept)} became ${JSON.stringify(text)}`;
  }
  // A block of HTML dropped at the top is that HTML, which opens there as Markdown kept as written.
  if (isHtmlBlock(w.node)) return text === w.node.attrs.md ? null : `HTML saved as ${JSON.stringify(text)}`;
  if (got.type.name === 'mdKept') return `${JSON.stringify(text)} opens as kept`;
  return meaning(got) === meaning(w.node) ? null : `${w.node.toString()} saved as ${JSON.stringify(text)}`;
}

/** Why the file doesn't read back as what's shown, or null. */
function fault(md: string, shown: PmNode, sources: Sources): string | null {
  const back = readDefined(md, [shown]);
  if (!back) return 'not read';
  let at = 0;
  for (const w of shownBlocks(shown, sources)) {
    if (at >= back.doc.childCount) return `${back.doc.childCount} blocks, too few`;
    if (w.typed) {
      const n = typedSpan(back, at, w.kept as string);
      if (!n) return `typed ${JSON.stringify(w.kept)} isn't in the file as written`;
      at += n;
      continue;
    }
    const why = blockFault(w, back.doc.child(at), back.sources[at]?.text ?? '');
    if (why) return why;
    at++;
  }
  // A file of nothing reads as one empty paragraph.
  const left = at === 0 && back.doc.childCount === 1 && isBlank(back.doc.child(0)) ? 0 : back.doc.childCount - at;
  return left === 0 ? null : `${back.doc.childCount} blocks, not ${at}`;
}

/** The blocks made plain text by these fixes, as they were. */
function flatShapes(doc: PmNode, fixes: Fix[]): string[] {
  return fixes.filter((f) => !isRemoval(f) && f.flat).map((f) => doc.nodeAt(f.from)?.toString().slice(0, 300) ?? '?');
}

interface Tally {
  steps: number;
  fixed: number;
  faults: string[];
  flats: string[];
}

/** Writes the document as the editor does, brings it in line, and checks it; false to end the session. */
function check(s: Session, log: string[], tally: Tally): boolean {
  const { ed } = s;
  /** Notes what went wrong; false, as the session ends there. */
  const say = (why: string): false => {
    tally.faults.push(`${why}\n  steps=${log.slice(-6).join(' ')}\n  doc=${ed.state.doc.toString().slice(0, 400)}`);
    return false;
  };
  let out: ReturnType<typeof writeDocument>;
  try {
    out = writeDocument(ed.state.doc, s.sources);
    tally.flats.push(...flatShapes(ed.state.doc, out.fixes));
    if (out.fixes.length) {
      tally.fixed++;
      ed.view.dispatch(applyFixes(ed.state.tr, out.fixes).setMeta('addToHistory', false));
      out = writeDocument(ed.state.doc, s.sources);
      if (out.fixes.length) return say('brought in line, it still needed fixes');
    }
  } catch (e) {
    return say(`threw ${(e as Error).cause ?? e}`);
  }
  const why = fault(out.markdown, ed.state.doc, s.sources) ?? strayFault(out.markdown, ed.state.doc, s.sources);
  return why ? say(why) : true;
}

/**
 * Why a block's written bytes hold a character the editor takes out (`hasStray`) that its own source didn't, or null:
 * each block written with one is a block of the file the editor still holds as itself, never another with its text.
 */
function strayFault(md: string, shown: PmNode, sources: Sources): string | null {
  const back = readDoc(md, shown.type.schema);
  const own = new Map<string, number>();
  shown.forEach((child) => {
    const text = sources.byNode.get(child)?.text;
    if (text !== undefined) own.set(text, (own.get(text) ?? 0) + 1);
  });
  for (const { text } of back?.sources ?? []) {
    if (!hasStray(text)) continue;
    const left = own.get(text) ?? 0;
    if (left === 0) return `${JSON.stringify(text)} written for a block that isn't it`;
    own.set(text, left - 1);
  }
  return null;
}

/** A document of a few blocks from the pool. */
const bodyOf = (r: Random) =>
  `${Array.from({ length: 2 + Math.floor(r.rnd() * 4) }, () => r.pick(POOL)).join('\n\n')}\n`;

/** Tables of different shapes, to have rows and columns moved, added and deleted in. */
const TABLES = [
  '| a | b |\n| --- | :-: |\n| c | d |',
  '| h1 | h2 | h3 |\n| :-- | --: | --- |\n| a | `b` | c@d.com |\n| *e* | f | |\n| g | h | i |',
  '| x |\n| --- |\n| 1 |\n| 2 |\n| 3 |',
  '| a | b | c | d |\n| --- | --- | --- | --- |\n| 1 | 2 | 3 | 4 |',
];
const tablesBody = (r: Random) => `${r.pick(TABLES)}\n\n${r.pick(POOL)}\n`;

/** Table controls that threw: a control is only run where it can be, so one that throws is a bug. */
const controlFaults: string[] = [];

function runControl(r: Random, ed: Editor) {
  const control = r.pick(TABLE_STEPS);
  try {
    control(ed.state, ed.view.dispatch);
  } catch (e) {
    controlFaults.push(`${control.name || 'a control'}: ${e} in ${ed.state.doc.toString().slice(0, 200)}`);
  }
}

/** A step in a table: a control, some typing in a cell, a key, or undo and redo. */
function tableStep(r: Random, s: Session): string {
  const { ed } = s;
  const spots = caretSpots(ed.state.doc);
  const kind = r.pick(['control', 'control', 'control', 'control', 'type', 'key', 'undo']);
  ed.commands.setTextSelection(r.pick(spots));
  if (kind === 'control') runControl(r, ed);
  else if (kind === 'type') ed.view.dispatch(ed.state.tr.insertText(r.pick(TYPED)));
  else if (kind === 'key') ed.commands.keyboardShortcut(r.pick(['Enter', 'Tab', 'Backspace', 'Mod-b']));
  else (r.rnd() < 0.7 ? ed.commands.undo : ed.commands.redo)();
  return kind;
}

function session(
  r: Random,
  steps: number,
  tally: Tally,
  make = bodyOf,
  next: (r: Random, s: Session) => string = step,
) {
  const element = document.createElement('div');
  document.body.append(element);
  const ed = new Editor({
    element,
    extensions: editorExtensions({ onLink: () => {} }),
    injectCSS: false,
    editorProps: { transformPastedHTML: cleanPastedHtml },
  });
  const body = make(r);
  const read = readDoc(body, ed.schema) as ReadDoc;
  ed.view.dispatch(
    ed.state.tr.replaceWith(0, ed.state.doc.content.size, read.doc.content).setMeta('addToHistory', false),
  );
  const s: Session = { ed, sources: sourcesOf(ed.state.doc, read) };
  const log: string[] = [];
  for (let i = 0; i < steps; i++) {
    try {
      log.push(next(r, s));
    } catch {
      // A step that isn't possible where it landed.
    }
    tally.steps++;
    if (!check(s, log, tally)) break;
  }
  ed.destroy();
  element.remove();
}

/** More seeds for a longer run: `EDITOR_FUZZ_SEEDS=20 npx vitest run src/shell/editor/editorFuzz.test.ts`. */
const SEEDS = Array.from({ length: Number(process.env.EDITOR_FUZZ_SEEDS ?? 3) }, (_, i) => i + 1);

describe('editing sessions in the editor', () => {
  it.each(SEEDS)('never fail to write, need no plain-text last resort, and save what is shown (seed %i)', (seed) => {
    const r = seeded(seed);
    const tally: Tally = { steps: 0, fixed: 0, faults: [], flats: [] };
    for (let k = 0; k < 40; k++) session(r, 30, tally);
    if (process.env.EDITOR_FUZZ_SEEDS)
      console.log(
        `seed ${seed}: ${tally.steps} steps, ${tally.fixed} brought in line, ${tally.flats.length} made plain text, ${tally.faults.length} faults`,
      );
    expect(tally.faults.slice(0, 3)).toEqual([]);
    expect([...new Set(tally.flats)].slice(0, 5)).toEqual([]);
    expect(tally.steps).toBeGreaterThan(1000);
  });
});

describe('editing a table in the editor', () => {
  it.each(SEEDS)('writes rows and columns moved, added and deleted as the table shown (seed %i)', (seed) => {
    const r = seeded(seed + 100);
    const tally: Tally = { steps: 0, fixed: 0, faults: [], flats: [] };
    for (let k = 0; k < 40; k++) session(r, 30, tally, tablesBody, tableStep);
    expect(controlFaults.slice(0, 3)).toEqual([]);
    expect(tally.faults.slice(0, 3)).toEqual([]);
    expect([...new Set(tally.flats)].slice(0, 5)).toEqual([]);
    expect(tally.steps).toBeGreaterThan(1000);
  });
});
