import { describe, expect, it } from 'vitest';
import {
  cleanRuns,
  MAX_NOTE_TEXT,
  markedText,
  type NodeLike,
  parseRuns,
  runsFromDom,
  runsFromMarked,
  toggleBold,
} from './notes.ts';

const text = (value: string): NodeLike => ({ nodeType: 3, nodeName: '#text', nodeValue: value, childNodes: [] });
const el = (nodeName: string, children: NodeLike[] = [], fontWeight = ''): NodeLike => ({
  nodeType: 1,
  nodeName,
  nodeValue: null,
  childNodes: children,
  style: { fontWeight },
});
const root = (...children: NodeLike[]) => el('DIV', children);

describe('cleanRuns', () => {
  it('joins neighbours of the same weight and drops empties', () => {
    expect(cleanRuns([{ text: 'a' }, { text: '' }, { text: 'b', bold: false }, { text: 'c', bold: true }])).toEqual([
      { text: 'ab' },
      { text: 'c', bold: true },
    ]);
  });

  it('caps the length across runs', () => {
    const runs = cleanRuns([{ text: 'x'.repeat(MAX_NOTE_TEXT) }, { text: 'more', bold: true }]);
    expect(runs).toEqual([{ text: 'x'.repeat(MAX_NOTE_TEXT) }]);
  });
});

describe('runsFromMarked', () => {
  it('reads **marked** text back into runs, and is what markedText writes', () => {
    const runs = [{ text: 'Check ' }, { text: 'this', bold: true }, { text: ' first' }];
    expect(runsFromMarked(markedText(runs))).toEqual(runs);
    expect(runsFromMarked('plain')).toEqual([{ text: 'plain' }]);
    expect(runsFromMarked('a **open')).toEqual([{ text: 'a ' }, { text: 'open', bold: true }]);
    expect(runsFromMarked('')).toEqual([]);
  });
});

describe('parseRuns', () => {
  it('takes only text and a true bold', () => {
    expect(parseRuns([{ text: 'a', bold: 'yes' }, null, 3, { text: 'b', bold: true }])).toEqual([
      { text: 'a' },
      { text: 'b', bold: true },
    ]);
    expect(parseRuns('a')).toEqual([]);
  });
});

describe('toggleBold', () => {
  it('bolds a mixed note, and un-bolds an all-bold one', () => {
    const bold = toggleBold([{ text: 'a' }, { text: 'b', bold: true }]);
    expect(bold).toEqual([{ text: 'ab', bold: true }]);
    expect(toggleBold(bold)).toEqual([{ text: 'ab' }]);
  });
});

describe('runsFromDom', () => {
  it('reads bold from b, strong and font-weight, and regular from an override', () => {
    expect(
      runsFromDom(
        root(
          text('a'),
          el('B', [text('b')]),
          el('STRONG', [text('c')]),
          el('SPAN', [text('d')], '700'),
          el('B', [el('SPAN', [text('e')], 'normal')]),
        ),
      ),
    ).toEqual([{ text: 'a' }, { text: 'bcd', bold: true }, { text: 'e' }]);
  });

  it('turns br and blocks into line breaks', () => {
    expect(runsFromDom(root(text('a'), el('BR'), text('b'), el('DIV', [text('c')])))).toEqual([{ text: 'a\nb\nc' }]);
  });

  it('ignores the br a browser ends the text with, but keeps a real last line break', () => {
    expect(runsFromDom(root(text('a'), el('BR')))).toEqual([{ text: 'a' }]);
    expect(runsFromDom(root(text('a'), el('BR'), el('BR')))).toEqual([{ text: 'a\n' }]);
  });

  it('reads an empty editor as no text', () => {
    expect(runsFromDom(root())).toEqual([]);
    expect(runsFromDom(root(el('BR')))).toEqual([]);
  });
});
