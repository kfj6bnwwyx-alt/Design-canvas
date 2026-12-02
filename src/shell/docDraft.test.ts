import { describe, expect, it } from 'vitest';
import {
  draftText,
  isDirty,
  keepMine,
  loadTheirs,
  markSent,
  received,
  saved,
  shouldSave,
  startDraft,
  titleFieldValue,
  typed,
  unsent,
} from './docDraft.ts';

const FILE = '---\ntitle: Brief\nowner: sam\n---\n\nHello';

describe('a document being written', () => {
  it('starts from the file, with nothing to save', () => {
    const d = startDraft(FILE);
    expect(d.title).toBe('Brief');
    expect(d.body).toBe('Hello');
    expect(draftText(d)).toBe(FILE);
    expect(isDirty(d)).toBe(false);
    expect(shouldSave(d)).toBe(false);
  });

  it('keeps frontmatter it does not show when the title and text change', () => {
    const d = typed(startDraft(FILE), { title: 'Brief: v2', body: 'Hi' });
    expect(draftText(d)).toBe('---\ntitle: "Brief: v2"\nowner: sam\n---\n\nHi');
    expect(shouldSave(d)).toBe(true);
  });

  it('does not send the same text twice while a write is out', () => {
    const d = typed(startDraft(FILE), { body: 'Hi' });
    const out = markSent(d, draftText(d));
    expect(shouldSave(out)).toBe(false);
    expect(shouldSave(unsent(out, draftText(d)))).toBe(true);
  });

  it('takes a saved write as the new file', () => {
    const d = typed(startDraft(FILE), { body: 'Hi' });
    const done = saved(markSent(d, draftText(d)), draftText(d));
    expect(done.sent).toEqual([]);
    expect(isDirty(done)).toBe(false);
  });

  it('shows a file changed elsewhere straight away when nothing is unsaved', () => {
    const d = received(startDraft(FILE), 'New text');
    expect(d.body).toBe('New text');
    expect(d.elsewhere).toBeNull();
  });

  it('knows its own write coming back, even with more typed since', () => {
    const first = typed(startDraft(FILE), { body: 'Hi' });
    const out = markSent(first, draftText(first));
    const more = typed(out, { body: 'Hi there' });
    const back = received(more, draftText(first));
    expect(back.elsewhere).toBeNull();
    expect(back.body).toBe('Hi there');
    expect(back.base).toBe(draftText(first));
    expect(shouldSave(back)).toBe(true);
  });

  it('keeps unsaved typing when the file changes underneath, and holds saving until the person chooses', () => {
    const d = received(typed(startDraft(FILE), { body: 'Mine' }), 'Theirs');
    expect(d.body).toBe('Mine');
    expect(d.elsewhere).toBe('Theirs');
    expect(shouldSave(d)).toBe(false);
    // The same change heard twice is still one choice.
    expect(received(d, 'Theirs')).toBe(d);
  });

  it('loads the newer file, dropping the typing', () => {
    const d = loadTheirs(received(typed(startDraft(FILE), { body: 'Mine' }), 'Theirs'));
    expect(d.body).toBe('Theirs');
    expect(isDirty(d)).toBe(false);
  });

  it('keeps the typing over the newer file, with that file’s frontmatter', () => {
    const theirs = '---\ntitle: Brief\nabout: /pricing\n---\n\nTheirs';
    const d = keepMine(received(typed(startDraft(FILE), { body: 'Mine' }), theirs));
    expect(d.elsewhere).toBeNull();
    expect(d.base).toBe(theirs);
    expect(draftText(d)).toBe('---\ntitle: Brief\nabout: /pricing\n---\n\nMine');
    expect(shouldSave(d)).toBe(true);
  });

  it('settles when the file changes to exactly what was typed', () => {
    const d = typed(startDraft(FILE), { body: 'Same' });
    const back = received(d, draftText(d));
    expect(back.elsewhere).toBeNull();
    expect(isDirty(back)).toBe(false);
  });
});

describe('the title field', () => {
  it('is empty for a document still called Untitled, and shows any other title', () => {
    expect(titleFieldValue('Untitled')).toBe('');
    expect(titleFieldValue(' Untitled ')).toBe('');
    expect(titleFieldValue('Untitled plans')).toBe('Untitled plans');
    expect(titleFieldValue('Checkout brief')).toBe('Checkout brief');
  });
});
