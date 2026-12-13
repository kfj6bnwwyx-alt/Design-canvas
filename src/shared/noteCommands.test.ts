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
});
