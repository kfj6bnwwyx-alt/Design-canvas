import { describe, expect, it } from 'vitest';
import { readCodexNote, withCodexNote } from './codexNote.ts';

const note = { after: 'Temporary folder.', add: 'Codex can read it.' };

describe('withCodexNote', () => {
  it('adds to its own notice, and only while Codex is the agent', () => {
    const notices = ['Temporary folder.', 'Another canvas.'];
    expect(withCodexNote(notices, note, 'codex')).toEqual(['Temporary folder. Codex can read it.', 'Another canvas.']);
    expect(withCodexNote(notices, note, 'claude')).toEqual(notices);
    expect(withCodexNote(notices, null, 'codex')).toEqual(notices);
  });
});

describe('readCodexNote', () => {
  it('takes only the two texts', () => {
    expect(readCodexNote({ ...note, extra: 1 })).toEqual(note);
    for (const bad of [null, undefined, 'x', { after: 'a' }]) expect(readCodexNote(bad)).toBeNull();
  });
});
