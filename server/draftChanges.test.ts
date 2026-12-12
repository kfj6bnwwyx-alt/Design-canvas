import { describe, expect, it } from 'vitest';
import { draftsChanged, textHash } from './draftChanges.ts';

describe('draftsChanged', () => {
  it('is nothing when every file is what was last written or seen', () => {
    const known = new Map([['a', textHash('x')]]);
    expect(draftsChanged(known, new Map([['a', textHash('x')]])).changed).toEqual([]);
  });

  it('names a draft whose text changed, and one that is new', () => {
    const known = new Map([['a', textHash('x')]]);
    const now = new Map([
      ['a', textHash('y')],
      ['b', textHash('z')],
    ]);
    const out = draftsChanged(known, now);
    expect(out.changed).toEqual(['a', 'b']);
    // Looked at again, nothing is new.
    expect(draftsChanged(out.known, now).changed).toEqual([]);
  });

  it('forgets a file that went away without announcing it, and says so if it comes back', () => {
    const known = new Map([['a', textHash('x')]]);
    const gone = draftsChanged(known, new Map());
    expect(gone.changed).toEqual([]);
    expect(draftsChanged(gone.known, new Map([['a', textHash('x')]])).changed).toEqual(['a']);
  });
});
