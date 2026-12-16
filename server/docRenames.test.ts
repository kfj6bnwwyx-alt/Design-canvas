import { describe, expect, it } from 'vitest';
import { RENAME_WINDOW_MS, RenameFinder, type Seen } from './docRenames.ts';

const docs = (...pairs: string[]): Seen[] => pairs.map((p) => ({ slug: p.split(':')[0], hash: p.split(':')[1] }));

describe('RenameFinder', () => {
  it('says nothing the first time it looks', () => {
    expect(new RenameFinder().look(docs('a:1'), 0)).toBeNull();
  });

  it('knows one file gone and one new with the same content', () => {
    const finder = new RenameFinder();
    finder.look(docs('a:1', 'b:2'), 0);
    expect(finder.look(docs('b:2', 'c:1'), 50)).toEqual({ from: 'a', to: 'c' });
  });

  it('knows it when the two are seen in separate looks, close in time', () => {
    const finder = new RenameFinder();
    finder.look(docs('a:1'), 0);
    expect(finder.look(docs(), 10)).toBeNull();
    expect(finder.look(docs('c:1'), 500)).toEqual({ from: 'a', to: 'c' });
  });

  it('says it once', () => {
    const finder = new RenameFinder();
    finder.look(docs('a:1'), 0);
    finder.look(docs('c:1'), 10);
    expect(finder.look(docs('c:1'), 20)).toBeNull();
  });

  it('is not sure when the content differs', () => {
    const finder = new RenameFinder();
    finder.look(docs('a:1'), 0);
    expect(finder.look(docs('c:2'), 10)).toBeNull();
  });

  it('is not sure with two files gone, or two new', () => {
    const two = new RenameFinder();
    two.look(docs('a:1', 'b:1'), 0);
    expect(two.look(docs('c:1'), 10)).toBeNull();
    const copies = new RenameFinder();
    copies.look(docs('a:1'), 0);
    expect(copies.look(docs('c:1', 'd:1'), 10)).toBeNull();
  });

  it('is not sure when a file only appears, or only goes', () => {
    const finder = new RenameFinder();
    finder.look(docs('a:1'), 0);
    expect(finder.look(docs('a:1', 'b:1'), 10)).toBeNull();
    expect(finder.look(docs('b:1'), 20)).toBeNull();
  });

  it('forgets a file gone for longer than a rename takes', () => {
    const finder = new RenameFinder();
    finder.look(docs('a:1'), 0);
    finder.look(docs(), 10);
    expect(finder.look(docs('c:1'), RENAME_WINDOW_MS + 100)).toBeNull();
  });
});
