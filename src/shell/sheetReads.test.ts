import { describe, expect, it, vi } from 'vitest';
import { sheetReadsStore, showText } from './sheetReads.ts';

const read = { cells: 8, shown: 7, waiting: 0, failed: [{ cell: 'Button/a', why: 'No.' }] };

describe('sheetReads', () => {
  it('has what each screen’s page last said, until another loads there', () => {
    const reads = sheetReadsStore();
    const heard = vi.fn();
    reads.subscribe(heard);
    reads.set('a', read);
    expect([reads.of('a'), reads.of('b')]).toEqual([read, null]);
    reads.set('a', null);
    reads.set('a', null);
    expect(reads.of('a')).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('says how many show only once every cell has answered', () => {
    expect(showText(read)).toBe('7 of 8 show');
    expect(showText({ ...read, shown: 6, waiting: 1 })).toBe('Drawing…');
    expect(showText(null)).toBeNull();
    expect(showText({ cells: 0, shown: 0, waiting: 0, failed: [] })).toBe('Its page has opened with nothing on it.');
  });
});
