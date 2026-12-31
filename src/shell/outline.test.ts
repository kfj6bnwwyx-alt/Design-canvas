import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { draftPage } from '../shared/drafts.ts';
import { entryIdOf, filterOutline, itemOf, noteLabel, numberTwins, outlineOf, twinNumbers } from './outline.ts';

const frame = (id: string, x: number, y: number, extra: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x,
  y,
  ...extra,
});

const board = (parts: Partial<Board>): Board => ({ frames: [], notes: [], connectors: [], ...parts });

describe('outlineOf', () => {
  it('reads top to bottom, and left to right within a row', () => {
    const b = board({
      frames: [frame('b', 500, 10), frame('a', 0, 0), frame('c', 0, 900)],
      notes: [{ id: 'n', x: 250, y: 30, runs: [{ text: 'hi' }] }],
    });
    expect(outlineOf(b).map((e) => e.id)).toEqual(['a', 'n', 'b', 'c']);
  });

  it('keeps screens a little out of line in one row', () => {
    const b = board({ frames: [frame('right', 400, 0), frame('left', 0, 60)] });
    expect(outlineOf(b).map((e) => e.id)).toEqual(['left', 'right']);
  });

  it('starts a new row when the top is clearly lower', () => {
    const b = board({ frames: [frame('low', 0, 300), frame('high', 900, 0)] });
    expect(outlineOf(b).map((e) => e.id)).toEqual(['high', 'low']);
  });

  it('names a screen by its name, its variant or its device, with where it is', () => {
    const b = board({
      frames: [
        frame('s', 0, 0, { path: '/pricing', name: 'Pricing' }),
        frame('d', 400, 0, { path: '/pricing' }),
        frame('v', 800, 0, { path: '/pricing', variant: { name: 'Variant A', of: 's' } }),
      ],
    });
    expect(outlineOf(b)).toEqual([
      { kind: 'screen', id: 's', label: 'Pricing', detail: 'Laptop · /pricing' },
      { kind: 'screen', id: 'd', label: 'Laptop', detail: '/pricing' },
      { kind: 'screen', id: 'v', label: 'Variant A', detail: 'Variant · Laptop · /pricing' },
    ]);
  });

  it('shows an option as one, and a draft by its name', () => {
    const b = board({
      frames: [
        frame('o', 0, 0, { path: '/x', name: 'Bold', optionOf: 's' }),
        frame('dr', 400, 0, { path: draftPage('signup'), name: '  Sign up  ' }),
        frame('dn', 800, 0, { path: draftPage('checkout') }),
      ],
    });
    const entries = outlineOf(b);
    expect(entries[0]).toMatchObject({ kind: 'screen', label: 'Bold', detail: 'Option · Laptop · /x' });
    expect(entries[1]).toMatchObject({ kind: 'draft', label: 'Sign up', detail: 'Draft · Laptop' });
    expect(entries[2]).toMatchObject({ kind: 'draft', label: 'checkout' });
  });

  it('labels documents by title, or by file name when the file is missing', () => {
    const b = board({
      docs: [
        { id: 'd1', x: 0, y: 0, slug: 'brief', width: 360 },
        { id: 'd2', x: 400, y: 0, slug: 'gone', width: 360 },
      ],
    });
    const entries = outlineOf(b, { brief: { title: 'The brief', about: ['/pricing', '/'] } });
    expect(entries).toEqual([
      { kind: 'doc', id: 'd1', label: 'The brief', detail: 'About /pricing, /' },
      { kind: 'doc', id: 'd2', label: 'gone' },
    ]);
  });

  it('is empty for an empty board', () => {
    expect(outlineOf(board({}))).toEqual([]);
  });
});

describe('noteLabel', () => {
  it('uses the first line that says something, without bold marks', () => {
    expect(noteLabel('\n  \n**Fix** the header\nsecond')).toBe('Fix the header');
  });

  it('says so for an empty note, and cuts a long one', () => {
    expect(noteLabel('  \n ')).toBe('Empty note');
    expect(noteLabel('x'.repeat(200))).toHaveLength(80);
  });
});

describe('filterOutline', () => {
  const entries = outlineOf(
    board({
      frames: [frame('a', 0, 0, { name: 'Pricing', path: '/pricing' }), frame('b', 400, 0, { path: '/about' })],
    }),
  );

  it('keeps everything for an empty or blank query', () => {
    expect(filterOutline(entries, '')).toBe(entries);
    expect(filterOutline(entries, '   ')).toBe(entries);
  });

  it('matches label and detail, ignoring case and the space around it', () => {
    expect(filterOutline(entries, '  PRIC ').map((e) => e.id)).toEqual(['a']);
    expect(filterOutline(entries, '/about').map((e) => e.id)).toEqual(['b']);
    expect(filterOutline(entries, 'nothing')).toEqual([]);
  });
});

describe('what an entry stands for', () => {
  it('is a screen for a draft too', () => {
    expect(itemOf({ kind: 'draft', id: 'x', label: '' })).toEqual({ kind: 'frame', id: 'x' });
    expect(itemOf({ kind: 'note', id: 'n', label: '' })).toEqual({ kind: 'note', id: 'n' });
  });

  it('finds the entry a selection is on', () => {
    expect(entryIdOf(null)).toBeNull();
    expect(entryIdOf({ kind: 'note', id: 'n' })).toBe('n');
    expect(entryIdOf({ kind: 'connector', id: 'c' })).toBeNull();
  });
});

describe('twinNumbers', () => {
  it('gives the number of each screen that reads as one before it, in the reading order', () => {
    const at = (id: string, x: number, path: string) => ({ id, path, device: 'Laptop', x, y: 0 });
    const frames = [at('b', 900, '/orders?status='), at('a', 0, '/orders?status='), at('c', 1800, '/other')];
    expect([...twinNumbers({ frames, notes: [], connectors: [] })]).toEqual([['b', 2]]);
  });
});

describe('numberTwins', () => {
  it('tells screens that read alike apart, in reading order, and leaves the rest as they are', () => {
    const b = board({ frames: [frame('b', 500, 0), frame('a', 0, 0), frame('c', 900, 0, { path: '/pricing' })] });
    expect(outlineOf(b).map((e) => [e.id, e.label])).toEqual([
      ['a', 'Laptop'],
      ['b', 'Laptop (2)'],
      ['c', 'Laptop'],
    ]);
  });

  it('numbers three, and does nothing to one', () => {
    const e = (id: string) => ({ kind: 'screen' as const, id, label: 'Laptop', detail: '/' });
    expect(numberTwins([e('1'), e('2'), e('3')]).map((x) => x.label)).toEqual(['Laptop', 'Laptop (2)', 'Laptop (3)']);
    expect(numberTwins([e('1')])).toEqual([e('1')]);
  });
});
