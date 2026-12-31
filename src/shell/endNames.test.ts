import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { DEFAULT_DEVICE } from '../model/viewport.ts';
import { draftPage } from '../shared/drafts.ts';
import { endInfo, endsInfo, onWholeScreen } from './endNames.ts';

const board: Board = {
  frames: [
    { id: 'f', path: '/cards', device: DEFAULT_DEVICE.name, x: 0, y: 0 },
    { id: 'g', path: '/home', device: DEFAULT_DEVICE.name, x: 0, y: 0, name: 'Start' },
  ],
  notes: [{ id: 'n', x: 0, y: 0, runs: [] }],
  docs: [{ id: 'd', slug: 'brief', x: 0, y: 0, width: 400 }],
  connectors: [],
};
const element = {
  page: '/cards',
  selector: 'button',
  text: '  Freeze\n card ',
  html: '<button class="b">Freeze card</button>',
};

describe('endInfo', () => {
  it('names an element by its text and page', () => {
    expect(endInfo(board, { item: 'f', element }, true)).toEqual({
      name: '“Freeze card” on /cards',
      onElement: true,
      lost: false,
    });
  });

  it('names an element with no text by its tag, and clips long text', () => {
    expect(endInfo(board, { item: 'f', element: { ...element, text: '' } }, true).name).toBe('<button> on /cards');
    const long = endInfo(board, { item: 'f', element: { ...element, text: 'a'.repeat(80) } }, true).name;
    expect(long).toBe(`“${'a'.repeat(27)}…” on /cards`);
  });

  it('names a note by what it says, a document by its title', () => {
    const more: Board = {
      ...board,
      frames: [...board.frames, { id: 'h', path: '/cards', device: 'Mobile', x: 0, y: 0 }],
      notes: [{ id: 'n', x: 0, y: 0, runs: [{ text: 'Check the\ntotal' }] }],
    };
    expect(endInfo(more, { item: 'n' }, false).name).toBe('Note “Check the”');
    expect(endInfo(more, { item: 'd' }, false, { brief: { title: ' The brief ' } }).name).toBe('Document “The brief”');
    expect(endInfo(more, { item: 'g' }, false).name).toBe('Start /home');
  });

  it('says when its element is not in view', () => {
    expect(endInfo(board, { item: 'f', element }, false).lost).toBe(true);
  });

  it('names a screen, a note, a document and a free point', () => {
    expect(endInfo(board, { item: 'f', side: 'top' }, false).name).toBe('Screen /cards');
    expect(endInfo(board, { item: 'g' }, false).name).toBe('Start /home');
    expect(endInfo(board, { item: 'n' }, false).name).toBe('A note');
    expect(endInfo(board, { item: 'd' }, false).name).toBe('Document “brief”');
    expect(endInfo(board, { x: 1, y: 2 }, false)).toEqual({
      name: 'A point on the board',
      onElement: false,
      lost: false,
    });
  });
});

describe('a draft’s ends', () => {
  const path = draftPage('order-placed');
  const drafted: Board = {
    ...board,
    frames: [
      { id: 'named', path, device: DEFAULT_DEVICE.name, x: 0, y: 0, name: 'Order placed' },
      { id: 'bare', path, device: 'Mobile', x: 0, y: 0 },
    ],
  };
  it('names an element’s page as the panel does', () => {
    const end = { item: 'named', element: { ...element, page: path } };
    expect(endInfo(drafted, end, true).name).toBe('“Freeze card” on Draft · Order placed');
  });

  it('names a screen once, with no address', () => {
    expect(endInfo(drafted, { item: 'named' }, false).name).toBe('Draft · Order placed');
    expect(endInfo(drafted, { item: 'bare' }, false).name).toBe('Draft · Order placed');
    expect(endInfo({ ...drafted, frames: [drafted.frames[1]] }, { item: 'bare' }, false).name).toBe(
      'Draft · order-placed',
    );
  });

  it('says each screen by its own name first, and never a variant’s', () => {
    const [named, bare] = drafted.frames;
    const other = { ...bare, id: 'other', name: 'Empty basket' };
    const variant = { ...bare, id: 'variant', name: 'Mine', variant: { of: 'named', name: 'Variant A' } };
    const many: Board = { ...drafted, frames: [named, other, variant] };
    const info = endsInfo(many, { from: { item: 'other' }, to: { item: 'variant' } }, {});
    expect([info.from.name, info.to.name]).toEqual(['Draft · Empty basket', 'Draft · Order placed']);
  });
});

describe('endsInfo', () => {
  it('takes each end with whether its box is known', () => {
    const box = { x: 0, y: 0, width: 1, height: 1, angle: 0 };
    const info = endsInfo(board, { from: { item: 'f', element }, to: { item: 'f', element } }, { from: box });
    expect([info.from.lost, info.to.lost]).toEqual([false, true]);
  });
});

describe('onWholeScreen', () => {
  it('keeps the screen and drops the element and side', () => {
    expect(onWholeScreen({ item: 'f', side: 'top', element })).toEqual({ item: 'f' });
    expect(onWholeScreen({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});
