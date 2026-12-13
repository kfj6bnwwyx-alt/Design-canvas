import { describe, expect, it } from 'vitest';
import { MAX_POINT_OFFSET } from './lineCommands.ts';
import { MAX_NOTE_COMMAND_TEXT, parseAddNote } from './noteCommands.ts';

describe('parseAddNote', () => {
  it('keeps the text, trimmed, and the screen it is beside', () => {
    expect(
      parseAddNote({ text: '  Check **this**  ', near: { page: '/a', device: 'Mobile' }, requestId: 'r' }),
    ).toEqual({
      text: 'Check **this**',
      near: { page: '/a', device: 'Mobile' },
    });
    expect(parseAddNote({ text: 'Hi' })).toEqual({ text: 'Hi' });
  });

  it('refuses no text, too much, and a place that leaves the app', () => {
    expect(parseAddNote({ text: '   ' })).toBeNull();
    expect(parseAddNote({ text: 'x'.repeat(MAX_NOTE_COMMAND_TEXT + 1) })).toBeNull();
    expect(parseAddNote({ text: 'x', near: { page: '//evil.com' } })).toBeNull();
    expect(parseAddNote({ text: 'x', near: 3 })).toBeNull();
    expect(parseAddNote(null)).toBeNull();
  });

  it('keeps which side of a screen, another note or a document the note goes on', () => {
    expect(parseAddNote({ text: 'x', near: { page: '/a', side: 'below' } })?.near).toEqual({
      page: '/a',
      side: 'below',
    });
    expect(parseAddNote({ text: 'x', near: { note: 'n_1', side: 'right' } })?.near).toEqual({
      note: 'n_1',
      side: 'right',
    });
    expect(parseAddNote({ text: 'x', near: { doc: 'brief' } })?.near).toEqual({ doc: 'brief' });
  });

  it('refuses a side that is not one, and an id or slug that is not one', () => {
    expect(parseAddNote({ text: 'x', near: { page: '/a', side: 'above' } })).toBeNull();
    expect(parseAddNote({ text: 'x', near: { note: '' } })).toBeNull();
    expect(parseAddNote({ text: 'x', near: { note: 'n'.repeat(65) } })).toBeNull();
    expect(parseAddNote({ text: 'x', near: { doc: '../etc' } })).toBeNull();
    expect(parseAddNote({ text: 'x', near: { doc: 3 } })).toBeNull();
    expect(parseAddNote({ text: 'x', near: {} })).toBeNull();
  });
});

describe('parseAddNote with a point', () => {
  it('keeps a spot of open canvas, as a line end has one', () => {
    expect(parseAddNote({ text: ' x ', point: { page: '/a', device: 'Mobile', x: -40, y: 12.5 } })).toEqual({
      text: 'x',
      point: { page: '/a', device: 'Mobile', x: -40, y: 12.5 },
    });
    expect(parseAddNote({ text: 'x', point: { page: '/a', x: 0, y: 0 } })).toEqual({
      text: 'x',
      point: { page: '/a', x: 0, y: 0 },
    });
  });

  it('refuses near and point together, whichever is valid', () => {
    const point = { page: '/a', x: 1, y: 2 };
    expect(parseAddNote({ text: 'x', near: { page: '/a' }, point })).toBeNull();
    expect(parseAddNote({ text: 'x', near: { page: '/a' }, point: {} })).toBeNull();
  });

  it('refuses a spot too far out, not a number, or on a page that leaves the app', () => {
    const at = (x: unknown, y: unknown, page: unknown = '/a') => parseAddNote({ text: 'x', point: { page, x, y } });
    expect(at(MAX_POINT_OFFSET, -MAX_POINT_OFFSET)).not.toBeNull();
    expect(at(MAX_POINT_OFFSET + 1, 0)).toBeNull();
    expect(at(0, -MAX_POINT_OFFSET - 1)).toBeNull();
    expect(at('1', 0)).toBeNull();
    expect(at(Number.NaN, 0)).toBeNull();
    expect(at(0, 0, '//evil.com')).toBeNull();
    expect(parseAddNote({ text: 'x', point: 5 })).toBeNull();
    expect(parseAddNote({ text: 'x', point: { x: 1, y: 1 } })).toBeNull();
  });
});
