import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { headingBox } from '../model/headings.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { parseBoardNotes } from '../shared/boardNotes.ts';
import { parseAddHeading } from '../shared/headingCommands.ts';
import { boardNotes } from './boardNotes.ts';
import { wantedHeadingSpot } from './headingCommands.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/pricing', device: 'Laptop', x: 1000, y: 500 }],
  notes: [],
  connectors: [],
  headings: [{ id: 'h', x: 1100, y: 600, text: 'Pricing', sub: 'plans', size: 'm' }],
};
const words = { text: 'Main site', size: 'm' as const };
const at = (near: object) => wantedHeadingSpot(board, {}, { near: near as never }, words, { x: 0, y: 0 });

describe('parseAddHeading', () => {
  it('reads text, a second line, a size and where, and makes the text one line', () => {
    expect(parseAddHeading({ text: ' Main\nsite ', sub: 'x', size: 'l', near: { page: '/', side: 'left' } })).toEqual({
      text: 'Main site',
      sub: 'x',
      size: 'l',
      near: { page: '/', side: 'left' },
    });
  });

  it('takes the sides a heading has and a note has not', () => {
    for (const side of ['right', 'below', 'left', 'above'])
      expect(parseAddHeading({ text: 'A', near: { page: '/', side } })).not.toBeNull();
    expect(parseAddHeading({ text: 'A', near: { page: '/', side: 'diagonal' } })).toBeNull();
  });

  it('refuses what a heading could not hold', () => {
    expect(parseAddHeading({ text: '  ' })).toBeNull();
    expect(parseAddHeading({ text: 'x'.repeat(81) })).toBeNull();
    expect(parseAddHeading({ text: 'A', sub: 'y'.repeat(121) })).toBeNull();
    expect(parseAddHeading({ text: 'A', size: 'xl' })).toBeNull();
    expect(parseAddHeading({ text: 'A', near: { page: '/' }, point: { page: '/', x: 0, y: 0 } })).toBeNull();
  });
});

describe('where a heading is wanted', () => {
  it('goes to the left of a screen, ending there, level with its top', () => {
    expect(at({ page: '/pricing', side: 'left' })).toEqual({ x: 920, y: 500, align: 'right' });
  });

  it('goes above a screen, clear of its label', () => {
    const spot = at({ page: '/pricing', side: 'above' });
    if ('error' in spot) throw new Error(spot.error);
    const { height } = headingBox({ x: 0, y: 0, ...words });
    expect(spot.y + height).toBeLessThan(500 - LABEL_SPACE);
    expect(spot.x).toBe(1000);
  });

  it('goes to the right by default, and below on request', () => {
    expect(at({ page: '/pricing' })).toMatchObject({ y: 500 });
    expect(at({ page: '/pricing', side: 'below' })).toMatchObject({ x: 1000 });
  });

  it('says when nothing is there', () => {
    expect(at({ page: '/nowhere' })).toHaveProperty('error');
    expect(at({ note: 'n_none' })).toHaveProperty('error');
    expect(at({ doc: 'none' })).toHaveProperty('error');
  });

  it('is in the middle of the view with nothing to go by, and at a point when one is given', () => {
    const middle = wantedHeadingSpot(board, {}, {}, words, { x: 500, y: 500 });
    expect(middle).not.toHaveProperty('error');
    const point = wantedHeadingSpot(board, {}, { point: { page: '/pricing', x: -50, y: 20 } }, words, { x: 0, y: 0 });
    expect(point).toEqual({ x: 950, y: 520 });
  });
});

describe('what Claude reads of headings', () => {
  it('lists them with the screen they are over, and survives being posted', () => {
    const names = [{ kind: 'screen' as const, name: 'Pricing', frameId: 'f' }];
    const read = boardNotes(board, names as never, {});
    expect(read.headings).toEqual([
      { id: 'h', text: 'Pricing', sub: 'plans', over: { screen: 'Pricing', page: '/pricing' } },
    ]);
    expect(parseBoardNotes(JSON.parse(JSON.stringify(read))).headings).toEqual(read.headings);
    expect(parseBoardNotes({ headings: [{ id: 3 }, { id: 'x', text: '' }] }).headings).toEqual([]);
  });
});
