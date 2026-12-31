// A heading as a board item: what it shares with notes and cards (copies, the menu, the outline, free space, the zoom
// rule that keeps its type readable) and what it doesn't (no Hide from AI, no lines).
import { describe, expect, it } from 'vitest';
import type { Board, Heading } from '../model/board.ts';
import { boundsOf } from '../model/boardLayout.ts';
import { MAX_HEADINGS } from '../model/boardParse.ts';
import { duplicateOf, FULL_HEADINGS, whyNotDuplicated, withDuplicate } from '../model/duplicates.ts';
import { boxesOverlap, itemBoxes } from '../model/freeSpace.ts';
import { headingBox, headingFont, subFont } from '../model/headings.ts';
import { freeHeadingAt } from '../model/newCardSpot.ts';
import { boardClipboard, canCopy, clipOf, pasteOf, whyNotPasted } from './boardClipboard.ts';
import { headingEntries } from './contextMenu.ts';
import { menuTitle } from './menuTitle.ts';
import { outlineOf } from './outline.ts';
import { selectionBox, stillDrawn } from './selection.ts';
import { boardSheets } from './zoomStyle.ts';

const heading = (id: string, x: number, y: number, more: Partial<Heading> = {}): Heading => ({
  id,
  x,
  y,
  text: 'Main site',
  size: 'm',
  ...more,
});
const frame = { id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 };
const boardOf = (headings: Heading[]): Board => ({ frames: [frame], notes: [], connectors: [], headings });

describe('duplicating and pasting a heading', () => {
  it('copies it as it reads, in a free place by it, with its own id', () => {
    const b = boardOf([heading('h', 0, -400, { sub: 'Marketing', size: 'l' })]);
    const d = duplicateOf(b, { kind: 'heading', id: 'h' }, {});
    if (d?.kind !== 'heading') throw new Error('no copy');
    expect(d.heading).toMatchObject({ text: 'Main site', sub: 'Marketing', size: 'l' });
    expect(d.heading.id).not.toBe('h');
    const after = withDuplicate(b, d);
    expect(after.headings).toHaveLength(2);
    const boxes = (after.headings ?? []).map(headingBox);
    expect(boxesOverlap(boxes[0], boxes[1])).toBe(false);
  });

  it('keeps which way it grows', () => {
    const b = boardOf([heading('h', -200, 0, { align: 'right' })]);
    const d = duplicateOf(b, { kind: 'heading', id: 'h' }, {});
    expect(d?.kind === 'heading' && d.heading.align).toBe('right');
  });

  it('says why not at the cap', () => {
    const full = boardOf(Array.from({ length: MAX_HEADINGS }, (_, i) => heading(`h${i}`, i * 4000, -400)));
    expect(whyNotDuplicated(full, { kind: 'heading', id: 'h0' }, {})).toBe(FULL_HEADINGS);
    expect(duplicateOf(full, { kind: 'heading', id: 'h0' }, {})).toBeNull();
  });

  it('is copied to the board clipboard and pasted where the pointer is, or beside the original', () => {
    const b = boardOf([heading('h', 0, -400)]);
    expect(canCopy({ kind: 'heading', id: 'h' })).toBe(true);
    const clip = clipOf(b, { kind: 'heading', id: 'h' }, {});
    expect(clip).toMatchObject({ kind: 'heading', heading: { id: 'h' } });
    if (!clip) return;
    const at = pasteOf(b, clip, {}, {}, { x: 5000, y: 5000 });
    expect(at?.kind === 'heading' && [at.heading.x, at.heading.y]).toEqual([5000, 5000]);
    const beside = pasteOf(b, clip, {}, {});
    expect(beside?.kind).toBe('heading');
    expect(whyNotPasted(b, clip, {})).toBeNull();
    boardClipboard.set(null);
  });
});

describe('finding room for a heading', () => {
  it('counts it as an obstacle for what is added or arranged', () => {
    const b = boardOf([heading('h', 0, -400)]);
    expect(itemBoxes(b, {})).toHaveLength(2);
  });

  it('puts a new one where it is wanted when that is clear, and by it when not', () => {
    const b = boardOf([heading('h', 0, -400)]);
    const want = { x: 0, y: -1200, text: 'Case studies', size: 'm' as const };
    expect(freeHeadingAt(b, {}, {}, want)).toEqual({ x: 0, y: -1200 });
    const taken = freeHeadingAt(b, {}, {}, { ...want, y: -400 });
    const box = headingBox({ ...want, ...taken });
    expect(itemBoxes(b, {}).some((o) => boxesOverlap(box, o))).toBe(false);
  });

  it('keeps a heading that grows leftward anchored by its right edge', () => {
    const want = { x: -200, y: 0, text: 'Larder & List', size: 's' as const, align: 'right' as const };
    const at = freeHeadingAt(boardOf([]), {}, {}, want);
    expect(at.x).toBe(-200);
  });

  it('is in what the board fits to', () => {
    const b = boardOf([heading('h', -5000, -400)]);
    expect(boundsOf(b, {})?.x).toBe(headingBox(heading('h', -5000, -400)).x);
  });
});

describe('selecting a heading', () => {
  const b = boardOf([heading('h', 100, 200)]);

  it('has a box to zoom to, and is still drawn while it is on the board', () => {
    expect(selectionBox({ kind: 'heading', id: 'h' }, b, {})).toEqual(headingBox(heading('h', 100, 200)));
    expect(stillDrawn({ kind: 'heading', id: 'h' }, b, {})).toBe(true);
    expect(stillDrawn({ kind: 'heading', id: 'h' }, boardOf([]), {})).toBe(false);
  });

  it('is named in its menu, by its text', () => {
    expect(menuTitle({ kind: 'heading', id: 'h' }, b)).toBe('Heading · Main site');
    expect(menuTitle({ kind: 'heading', id: 'gone' }, b)).toBeNull();
  });
});

describe("a heading's right-click menu", () => {
  const entry = (labels: string[], label: string) => labels.find((l) => l === label);

  it('is a note’s without Hide from AI', () => {
    const labels = headingEntries({ open: () => {}, duplicate: () => {}, remove: () => {} }).flatMap((e) =>
      e.kind === 'item' ? [e.label] : [],
    );
    expect(labels).toEqual(['Edit text', 'Duplicate', 'Copy', 'Paste', 'Delete']);
    expect(entry(labels, 'Hide from AI')).toBeUndefined();
  });

  it('says why it cannot be duplicated', () => {
    const [, dup] = headingEntries({ open: () => {}, whyNotDuplicated: 'No room', remove: () => {} });
    expect(dup).toMatchObject({ label: 'Duplicate', disabled: true, hint: 'No room' });
  });
});

describe('the outline', () => {
  it('lists headings in reading order among the rest, by their text, with the second line as detail', () => {
    const b = boardOf([heading('h', 0, -400, { sub: 'Marketing pages' })]);
    const entries = outlineOf(b);
    expect(entries[0]).toEqual({ kind: 'heading', id: 'h', label: 'Main site', detail: 'Marketing pages' });
    expect(entries[1].kind).toBe('screen');
  });
});

describe("a heading's type at each zoom", () => {
  const rules = (z: number) => boardSheets(z).sizes;
  const sizeIn = (css: string, selector: string) => {
    const at = css.indexOf(`${selector} { font-size: `);
    return Number.parseFloat(css.slice(at + selector.length + 14));
  };

  it('is its own size on the board until that is under its floor on screen', () => {
    expect(sizeIn(rules(1), '.heading-m')).toBe(72);
    expect(sizeIn(rules(0.5), '.heading-m')).toBe(72);
  });

  it.each([0.2, 0.05, 0.03, 0.01])('is never under its floor on screen at %s', (z) => {
    expect(sizeIn(rules(z), '.heading-s') * z).toBeGreaterThanOrEqual(14 - 0.01);
    expect(sizeIn(rules(z), '.heading-m') * z).toBeGreaterThanOrEqual(20 - 0.01);
    expect(sizeIn(rules(z), '.heading-l') * z).toBeGreaterThanOrEqual(28 - 0.01);
    expect(sizeIn(rules(z), '.heading-l .heading-sub') * z).toBeGreaterThanOrEqual(11 - 0.01);
    expect(headingFont('m', z)).toBeCloseTo(sizeIn(rules(z), '.heading-m'), 3);
    expect(subFont('m', z)).toBeCloseTo(sizeIn(rules(z), '.heading-m .heading-sub'), 3);
  });

  it('keeps its selection outline the same width on screen', () => {
    expect(rules(0.5)).toContain('.heading.is-selected { outline-width: 4px; outline-offset: 8px; }');
  });
});
