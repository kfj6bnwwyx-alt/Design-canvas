import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { endOnElement, pointFor, thingFor } from './lineCommands.ts';

const board: Board = {
  frames: [
    { id: 'f_lap', path: '/cards', device: 'Laptop', x: 0, y: 0 },
    { id: 'f_phone', path: '/cards', device: 'Mobile', x: 0, y: 0 },
    {
      id: 'f_var',
      path: '/home',
      device: 'Laptop',
      x: 0,
      y: 0,
      variant: { name: 'Roomy', of: 'f_lap' },
    } as Board['frames'][number],
  ],
  notes: [{ id: 'n_1', x: 0, y: 0, runs: [] }],
  docs: [{ id: 'd_1', slug: 'brief', x: 0, y: 0, width: 400 }],
  connectors: [],
};

describe('pointFor', () => {
  const moved: Board = { ...board, frames: [{ ...board.frames[0], x: 100, y: -50 }] };

  it('offsets from the screen corner, outside the screen too', () => {
    expect(pointFor(moved, { page: '/cards', x: 20, y: 30 })).toEqual({ x: 120, y: -20 });
    expect(pointFor(moved, { page: '/cards', x: -500, y: 0 })).toEqual({ x: -400, y: -50 });
  });

  it('says why when no screen shows the page', () => {
    expect(pointFor(moved, { page: '/nowhere', x: 0, y: 0 })).toHaveProperty('error');
  });
});

describe('thingFor', () => {
  it('finds a screen by its page, at the size asked for', () => {
    expect(thingFor(board, { page: '/cards' })).toEqual({ item: 'f_lap' });
    expect(thingFor(board, { page: '/cards', device: 'Mobile' })).toEqual({ item: 'f_phone' });
  });

  it('gives the screen and selector to look in for an element', () => {
    expect(thingFor(board, { page: '/cards', selector: 'button' })).toEqual({
      item: 'f_lap',
      frame: board.frames[0],
      selector: 'button',
    });
  });

  it('says why when no screen shows the page, or not at that size, and never takes a variant', () => {
    expect(thingFor(board, { page: '/nowhere' })).toEqual({
      error: 'No screen shows /nowhere. Add it with add_screens first.',
    });
    expect(thingFor(board, { page: '/cards', device: 'Tablet' })).toEqual({
      error: 'No screen shows /cards at Tablet. See list_screens.',
    });
    expect(thingFor(board, { page: '/home' })).toHaveProperty('error');
  });

  it('finds a note by id and a document by its card', () => {
    expect(thingFor(board, { note: 'n_1' })).toEqual({ item: 'n_1' });
    expect(thingFor(board, { doc: 'brief' })).toEqual({ item: 'd_1' });
    expect(thingFor(board, { note: 'n_9' })).toHaveProperty('error');
    expect(thingFor(board, { doc: 'other' })).toHaveProperty('error');
  });

  it('treats a note or document kept from Claude as not there', () => {
    const hidden: Board = {
      ...board,
      notes: [{ id: 'n_1', x: 0, y: 0, runs: [], hiddenFromAI: true }],
      docs: [{ id: 'd_1', slug: 'brief', x: 0, y: 0, width: 400, hiddenFromAI: true }],
    };
    expect(thingFor(hidden, { note: 'n_1' })).toHaveProperty('error');
    expect(thingFor(hidden, { doc: 'brief' })).toHaveProperty('error');
  });
});

describe('endOnElement', () => {
  it('records the element as the screen described it', () => {
    const snap = {
      page: '/cards',
      selector: 'main > button',
      text: 'Freeze',
      html: '<button>Freeze</button>',
      tag: 'button',
    };
    expect(endOnElement('f_lap', snap as ElementSnapshot)).toEqual({
      item: 'f_lap',
      element: { page: '/cards', selector: 'main > button', text: 'Freeze', html: '<button>Freeze</button>' },
    });
  });
});
