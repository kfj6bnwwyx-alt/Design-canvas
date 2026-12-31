import { describe, expect, it } from 'vitest';
import { boardSheets, viewerSheets } from '../shell/zoomStyle.ts';
import type { Heading } from './board.ts';
import { drawnBox, headingYields, meetZoom, yieldRules } from './headingYield.ts';

const h = (id: string, x: number, y: number, more: Partial<Heading> = {}): Heading => ({
  id,
  x,
  y,
  text: 'Alpha',
  size: 'm',
  ...more,
});

describe('meetZoom', () => {
  it('is the zoom where the floor makes two side by side meet', () => {
    // Without a canvas the text is estimated: 5 letters of 0.58em, so a medium one is 5 * 0.58 * 20 / z wide far out.
    const z = meetZoom(h('a', 0, 0), h('b', 600, 0));
    expect(z).toBeCloseTo((5 * 0.58 * 20) / 600, 4);
    expect(drawnBox(h('a', 0, 0), z * 0.99).width).toBeGreaterThan(600);
    expect(drawnBox(h('a', 0, 0), z * 1.01).width).toBeLessThan(600);
  });

  it('is nothing for two that never meet, or that already meet at their own sizes', () => {
    expect(meetZoom(h('a', 0, 0), h('b', 0, 100_000))).toBe(0);
    expect(meetZoom(h('a', 0, 0), h('b', 10, 10))).toBe(0);
  });

  it('counts a right-aligned heading as growing leftward', () => {
    expect(meetZoom(h('a', 0, 0, { align: 'right' }), h('b', 600, 0))).toBe(0);
    expect(meetZoom(h('a', 0, 0), h('b', 600, 0, { align: 'right' }))).toBeGreaterThan(0);
  });
});

describe('headingYields', () => {
  it('lets the smaller give way, wherever it is in the list', () => {
    const { rank, zooms } = headingYields([h('s', 600, 0, { size: 's' }), h('l', 0, 0, { size: 'l' })]);
    expect([...rank.keys()]).toEqual(['s']);
    expect(zooms).toHaveLength(1);
  });

  it('lets the later of two the same size give way, and ranks the first hidden first', () => {
    const { rank, zooms } = headingYields([h('a', 0, 0), h('b', 600, 0), h('c', 1200, 0), h('d', 0, 90_000)]);
    expect(rank.has('a')).toBe(false);
    expect(rank.has('d')).toBe(false);
    // b meets a sooner (further in) than c meets b.
    expect(rank.get('b')).toBe(0);
    expect(rank.get('c')).toBe(1);
    expect(zooms[0]).toBeGreaterThanOrEqual(zooms[1]);
  });

  it('is nothing for no headings', () => {
    expect(headingYields(undefined).zooms).toEqual([]);
  });
});

describe('yieldRules', () => {
  const zooms = [0.1, 0.05];

  it('hides nothing at a zoom above every meeting', () => {
    expect(yieldRules(zooms, 0.2)).toBe('');
  });

  it('hides by rank those that give way at the zoom, never one selected or being written', () => {
    const one = yieldRules(zooms, 0.08);
    expect(one).toContain('.heading[data-yield="0"]:not(.is-selected):not(:has(.heading-input))');
    expect(one).not.toContain('data-yield="1"');
    expect(one).toContain('visibility: hidden');
    expect(yieldRules(zooms, 0.01)).toContain('data-yield="1"');
  });

  it('is written in the board and the viewer sheets', () => {
    expect(boardSheets(0.01, null, zooms).sizes).toContain('data-yield="1"');
    expect(viewerSheets(0.01, null, zooms).sizes).toContain('data-yield="1"');
    expect(boardSheets(0.01).sizes).not.toContain('data-yield');
  });
});

describe('a heading with something above it', () => {
  const heading = { id: 'a', x: 0, y: 500, text: 'Alpha', size: 'm' as const };

  it('never gives way to it for lack of room: it stays at the readable size and shows', () => {
    expect(headingYields([heading], { a: { room: 220, under: 0 } }).zooms).toEqual([]);
    expect(headingYields([heading], { a: { room: 1, under: 0 } }).zooms).toEqual([]);
    expect(drawnBox({ ...heading, room: 220, under: 0 }, 0.02).height).toBeCloseTo((11 / 0.02) * 1.1, 5);
  });
});
