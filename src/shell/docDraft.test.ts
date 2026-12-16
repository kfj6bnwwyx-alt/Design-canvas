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
  stuck,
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

  it('starts from a file with Windows line endings with nothing to save, and writes the same ones', () => {
    const file = FILE.replace(/\n/g, '\r\n');
    const d = startDraft(file);
    expect(d.body).toBe('Hello');
    expect(isDirty(d)).toBe(false);
    expect(shouldSave(d)).toBe(false);
    const more = typed(startDraft(`${file}\r\nMore\r\n`), { body: 'Hello\r\nMore\r\nand more\r\n' });
    expect(draftText(more)).toBe('---\r\ntitle: Brief\r\nowner: sam\r\n---\r\n\r\nHello\r\nMore\r\nand more\r\n');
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

describe('a change that could not be written as Markdown', () => {
  it('counts as unsaved, though the text is the file’s', () => {
    const d = stuck(startDraft(FILE), true);
    expect(isDirty(d)).toBe(true);
    // Nothing new to write: the last text that could be written is the file already.
    expect(shouldSave(d)).toBe(false);
    expect(isDirty(stuck(d, false))).toBe(false);
  });

  it('offers a file changed elsewhere as a choice, never replacing what is typed', () => {
    const d = received(stuck(startDraft(FILE), true), 'Claude wrote this');
    expect(d.elsewhere).toBe('Claude wrote this');
    expect(d.body).toBe('Hello');
    expect(loadTheirs(d).stuck).toBe(false);
    expect(keepMine(d).stuck).toBe(true);
  });

  it('still saves what could be written before it', () => {
    const d = stuck(typed(startDraft(FILE), { body: 'Hi' }), true);
    expect(shouldSave(d)).toBe(true);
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
