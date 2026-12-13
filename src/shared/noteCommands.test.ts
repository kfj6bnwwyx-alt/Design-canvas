import { describe, expect, it } from 'vitest';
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
