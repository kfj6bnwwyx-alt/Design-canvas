import { describe, expect, it } from 'vitest';
import type { Board, FrameModel, Heading } from '../model/board.ts';
import { boxesOverlap } from '../model/freeSpace.ts';
import { headingBox } from '../model/headings.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { arrangedBoard, tidiedBoard } from './boardMaking.ts';
import { ridersOf } from './headingRiders.ts';

const W = 1000;
const H = 600;
const frame = (id: string, x: number, y: number, path = `/${id}`): FrameModel => ({
  id,
  path,
  device: 'Desktop',
  x,
  y,
});
const sizesFor = (frames: FrameModel[]) => Object.fromEntries(frames.map((f) => [f.id, { width: W, height: H }]));
const heading = (id: string, x: number, y: number, extra: Partial<Heading> = {}): Heading => ({
  id,
  x,
  y,
  text: 'Row name',
  size: 'm',
  ...extra,
});
const board = (frames: FrameModel[], headings: Heading[]): Board => ({ frames, notes: [], connectors: [], headings });

/** Whether any heading's box covers a screen (with its label). */
const anyOver = (b: Board, sizes: ReturnType<typeof sizesFor>) =>
  (b.headings ?? []).some((h) =>
    b.frames.some((f) =>
      boxesOverlap(headingBox(h), {
        x: f.x,
        y: f.y - LABEL_SPACE,
        width: sizes[f.id].width,
        height: sizes[f.id].height + LABEL_SPACE,
      }),
    ),
  );

describe('ridersOf', () => {
  const frames = [frame('a', 0, 0), frame('b', 1080, 0), frame('c', 0, 1000)];
  const sizes = sizesFor(frames);

  it('reads a right-aligned heading just left of a row as naming that row', () => {
    const [r] = ridersOf([heading('h', -80, 40, { align: 'right' })], frames, sizes);
    expect(r).toMatchObject({ id: 'h', frame: 'a', kind: 'left', dx: -80, dy: 40 });
  });

  it('reads a heading just over a screen as naming the group below it', () => {
    const [r] = ridersOf([heading('h', 1100, -200)], frames, sizes);
    expect(r).toMatchObject({ frame: 'b', kind: 'above', dx: 20, dy: -200 });
  });

  it('reads a heading between two rows as naming the row below it', () => {
    const [r] = ridersOf([heading('h', 0, 650)], frames, sizes);
    expect(r).toMatchObject({ frame: 'c', kind: 'above' });
  });

  it('names nothing when it is far from every screen, or level with none', () => {
    expect(ridersOf([heading('far', -3000, 0, { align: 'right' })], frames, sizes)).toEqual([]);
    expect(ridersOf([heading('below', 3000, 3000)], frames, sizes)).toEqual([]);
    expect(ridersOf(undefined, frames, sizes)).toEqual([]);
  });
});

describe('tidiedBoard', () => {
  it('keeps a row name left of its row and a section name over its group when the rows are laid out again', () => {
    // One long row that tidies into two: a name left of the first, a title over the screen that starts the second.
    const frames = [frame('a', 0, 0), frame('b', 1080, 0), frame('c', 2160, 0), frame('d', 3240, 0)];
    const sizes = sizesFor(frames);
    const headings = [
      heading('row1', -80, 0, { align: 'right' }),
      heading('title', 2160, -250, { size: 'l', text: 'Site' }),
      heading('alone', 5000, 5000, { text: 'Parked' }),
    ];
    const out = tidiedBoard(board(frames, headings), sizes, 2200);
    const at = (id: string) => out.frames.find((f) => f.id === id) as FrameModel;
    const h = (id: string) => out.headings?.find((x) => x.id === id) as Heading;
    expect(at('c')).toMatchObject({ x: 0 });
    expect(at('c').y).toBeGreaterThan(at('a').y);
    expect(h('row1')).toMatchObject({ x: -80, y: at('a').y });
    expect(h('title')).toMatchObject({ x: 0, y: at('c').y - 250 });
    // One that named nothing stays where it was.
    expect(h('alone')).toMatchObject({ x: 5000, y: 5000 });
    expect(anyOver(out, sizes)).toBe(false);
  });

  it('makes room over a row for the heading that names it, so it never lands on the row before', () => {
    const frames = [frame('a', 0, 0), frame('b', 0, 2000)];
    const sizes = sizesFor(frames);
    // A large title well over the second row: rows a row gap apart would put it over the first.
    const out = tidiedBoard(board(frames, [heading('t', 0, 2000 - 380, { size: 'l' })]), sizes, 1500);
    const b = out.frames.find((f) => f.id === 'b') as FrameModel;
    expect(out.headings?.[0]).toMatchObject({ x: 0, y: b.y - 380 });
    expect(anyOver(out, sizes)).toBe(false);
  });

  it('lays screens out clear of a heading that stays', () => {
    const frames = [frame('a', 0, 0), frame('b', 3000, 0)];
    const sizes = sizesFor(frames);
    // Between the two screens, too far from both to name either: the tidied row goes around it.
    const out = tidiedBoard(board(frames, [heading('mid', 1600, 100, { size: 's', text: 'x' })]), sizes);
    expect(out.headings?.[0]).toMatchObject({ x: 1600, y: 100 });
    expect(anyOver(out, sizes)).toBe(false);
  });
});

describe('arrangedBoard', () => {
  it('carries a row name and a section title with the screens arrange_screens moves', () => {
    const frames = [frame('a', 2000, 0, '/'), frame('b', 0, 3000, '/pricing')];
    const sizes = sizesFor(frames);
    const headings = [
      heading('pricing', -80, 3000, { align: 'right', text: 'Pricing' }),
      heading('home', 2000, -200, { text: 'Home' }),
    ];
    const out = arrangedBoard(board(frames, headings), sizes, { by: 'page' }, () => {});
    const at = (id: string) => out.frames.find((f) => f.id === id) as FrameModel;
    const h = (id: string) => out.headings?.find((x) => x.id === id) as Heading;
    expect(h('pricing')).toMatchObject({ x: at('b').x - 80, y: at('b').y });
    expect(h('home')).toMatchObject({ x: at('a').x, y: at('a').y - 200 });
    expect(anyOver(out, sizes)).toBe(false);
  });
});
