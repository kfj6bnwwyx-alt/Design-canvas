import { describe, expect, it } from 'vitest';
import { listedComponents, MAX_COMPONENTS } from './componentTools.ts';

const one = { name: 'Button', file: 'Button.tsx', uses: 2, parts: ['size (variant: s, m)'] };

describe('listedComponents', () => {
  it('gives the list as data, with a note only when there is more to say', () => {
    expect(listedComponents({ components: [one], complete: true, more: 0 })).toEqual([one]);
    expect(listedComponents({ components: [one], complete: false, more: 3 })).toEqual({
      components: [one],
      note: 'There are 3 more: give query to find them. Not all of the code could be read, so some may be missing.',
    });
    expect(listedComponents({ components: [], complete: true, more: 0 })).toEqual({
      components: [],
      note: 'No component was found, or none has that in its name or file.',
    });
    expect(MAX_COMPONENTS).toBe(50);
  });
});
