import { describe, expect, it } from 'vitest';
import type { PlacedSwap } from '../sourceFile.ts';
import { SwapJournal, undoing } from './journal.ts';

const TEXT = '<a class="p-4 m-2"><b class="p-4 gap-2">';
const FILE = { file: 'a.html', line: 1 };
const make = (text: string, swaps: PlacedSwap[]) =>
  [...swaps]
    .sort((a, b) => b.offset - a.offset)
    .reduce((t, s) => {
      expect(t.startsWith(s.from, s.offset)).toBe(true);
      return t.slice(0, s.offset) + s.to + t.slice(s.offset + s.from.length);
    }, text);
const swap = (text: string, from: string, to: string, nth = 0): PlacedSwap => {
  let offset = text.indexOf(from);
  for (let n = 0; n < nth; n++) offset = text.indexOf(from, offset + 1);
  return { offset, from, to };
};
/** A file whose hash is its text, written to through a journal. */
class Written {
  journal = new SwapJournal();
  text = TEXT;
  write(edit: string, ...swaps: PlacedSwap[]) {
    const before = this.text;
    this.text = make(before, swaps);
    this.journal.wrote(edit, { ...FILE, swaps, hash: this.text }, before);
  }
  putBack(edit: string) {
    const its = this.journal.get(edit);
    if (!its || its.hash !== this.text) return false;
    this.text = make(this.text, undoing(its));
    this.journal.putBack(edit, this.text);
    return true;
  }
}

describe('SwapJournal', () => {
  it('takes back several classes of other lengths, in any order', () => {
    const file = new Written();
    file.write('e1', swap(TEXT, 'm-2', 'm-10'), swap(TEXT, 'p-4', 'p-12'));
    expect(file.text).toBe('<a class="p-12 m-10"><b class="p-4 gap-2">');
    expect(file.putBack('e1')).toBe(true);
    expect(file.text).toBe(TEXT);
    expect(file.journal.get('e1')).toBeUndefined();
  });

  it.each([
    ['the first', ['e1', 'e2']],
    ['the last', ['e2', 'e1']],
  ])('takes back two edits of one file, %s first', (_name, order) => {
    const file = new Written();
    file.write('e1', swap(file.text, 'p-4', 'p-12'));
    file.write('e2', swap(file.text, 'p-4', 'p-0.5'), swap(file.text, 'gap-2', 'gap-12'));
    for (const edit of order) expect(file.putBack(edit)).toBe(true);
    expect(file.text).toBe(TEXT);
  });

  it('forgets a write whose class was written over', () => {
    const file = new Written();
    file.write('e1', swap(file.text, 'm-2', 'm-3'), swap(file.text, 'p-4', 'p-5'));
    file.write('e2', swap(file.text, 'p-5', 'p-6'));
    expect(file.journal.get('e1')).toBeUndefined();
    expect(file.putBack('e2')).toBe(true);
    expect(file.text).toBe('<a class="p-5 m-3"><b class="p-4 gap-2">');
  });

  it('leaves a write alone when the file was changed by someone else before the next', () => {
    const file = new Written();
    file.write('e1', swap(file.text, 'p-4', 'p-12'));
    const hash = file.text;
    file.text = `<!-- theirs -->${file.text}`;
    file.write('e2', swap(file.text, 'gap-2', 'gap-4'));
    expect(file.journal.get('e1')?.hash).toBe(hash);
    expect(file.putBack('e1')).toBe(false);
    expect(file.putBack('e2')).toBe(true);
  });

  it('keeps the latest writes only', () => {
    const journal = new SwapJournal();
    for (let i = 0; i <= 200; i++) journal.wrote(`e${i}`, { ...FILE, file: `${i}.html`, swaps: [], hash: 'h' }, 'g');
    expect(journal.get('e0')).toBeUndefined();
    expect(journal.get('e1')).toBeDefined();
  });
});
