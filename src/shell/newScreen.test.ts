import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { whyNotHere } from './drawnLanding.ts';
import { drawnBeside, typedHeight, typedPath } from './newScreen.ts';

describe('typedPath', () => {
  it.each([
    [' /pricing ', '/pricing'],
    ['pricing', '/pricing'],
    ['/#/orders', '/#/orders'],
  ])('takes %j as %s', (text, path) => {
    expect(typedPath(text)).toBe(path);
  });

  it.each(['', '   ', '//other.test/x', '/\\other.test'])('refuses %j', (text) => {
    expect(typedPath(text)).toBeNull();
  });
});

describe('typedHeight', () => {
  it('follows the page when nothing is typed, or no number', () => {
    expect(typedHeight('')).toBeUndefined();
    expect(typedHeight('tall')).toBeUndefined();
    expect(typedHeight('-4')).toBeUndefined();
  });

  it('keeps a number within what a screen can be', () => {
    expect(typedHeight(' 640 ')).toBe(640);
    expect(typedHeight('10')).toBe(200);
    expect(typedHeight('99999')).toBe(20_000);
  });
});

describe('drawnBeside', () => {
  const beside: FrameModel = { id: 'a', path: '/', device: 'Mobile', x: 0, y: 0 };
  const board: Board = { frames: [beside], notes: [], connectors: [] };

  it('goes to the right of the screen in use, where nothing is in the way', () => {
    const drawn = drawnBeside(board, {}, {}, beside, { device: 'Tablet', height: 500 });
    expect(drawn).toEqual({ box: { x: 470, y: 0, width: 768, height: 500 }, device: 'Tablet', height: 500 });
    expect(whyNotHere(board, {}, {}, drawn.box)).toBeNull();
  });

  it('takes the device’s height when none is given', () => {
    const drawn = drawnBeside(board, {}, {}, beside, { device: 'Laptop' });
    expect(drawn.box.height).toBe(800);
    expect(drawn).not.toHaveProperty('height');
  });
});
