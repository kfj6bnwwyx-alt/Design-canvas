import { describe, expect, it } from 'vitest';
import { parseBoardNotes } from './boardNotes.ts';

describe('parseBoardNotes', () => {
  it('keeps notes, documents and lines, a line ending at a document included', () => {
    const sent = {
      notes: [{ id: 'n', text: 'Hi', over: { screen: 'Home', page: '/' } }],
      docs: [{ id: 'd', slug: 'brief', title: 'The brief', over: { screen: 'Home', page: '/' } }],
      lines: [{ id: 'l', from: { doc: 'brief', side: 'left' }, to: { screen: 'Home', page: '/' }, arrow: 'end' }],
    };
    expect(parseBoardNotes(sent)).toEqual({ ...sent, headings: [] });
  });

  it("drops what isn't one, and names a document by its slug when it has no title", () => {
    const out = parseBoardNotes({
      docs: [
        { id: 'a', slug: 'brief' },
        { id: 'b', slug: '../secret', title: 'x' },
        { slug: 'no-id' },
        { id: 'c', slug: 'long', title: 'x'.repeat(500), over: { page: '/' } },
        'junk',
      ],
      lines: [{ id: 'l', from: { doc: '../x' }, to: { note: 'n' }, arrow: 'end' }],
    });
    expect(out.docs).toEqual([
      { id: 'a', slug: 'brief', title: 'brief' },
      { id: 'c', slug: 'long', title: 'x'.repeat(120) },
    ]);
    expect(out.lines).toEqual([]);
  });

  it('keeps the element a line starts at, bounded, and drops one with no selector', () => {
    const line = (element: unknown) => ({
      id: 'l',
      from: { screen: 'Home', page: '/', element },
      to: { note: 'n' },
      arrow: 'end',
    });
    const out = parseBoardNotes({
      lines: [line({ selector: 'main > button', text: 'x'.repeat(500), html: '<button>' }), line({ text: 'Book' })],
    });
    expect(out.lines[0].from).toEqual({
      screen: 'Home',
      page: '/',
      element: { selector: 'main > button', text: 'x'.repeat(200) },
    });
    expect(out.lines[1].from).toEqual({ screen: 'Home', page: '/' });
  });

  it('reads a board sent before there were documents', () => {
    expect(parseBoardNotes({ notes: [], lines: [] })).toEqual({ notes: [], docs: [], headings: [], lines: [] });
    expect(parseBoardNotes(null)).toEqual({ notes: [], docs: [], headings: [], lines: [] });
  });
});
