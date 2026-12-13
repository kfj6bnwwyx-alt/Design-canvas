import { describe, expect, it } from 'vitest';
import { parsePlaceDocs } from './docPlacement.ts';

describe('a request to place documents, as the board reads it', () => {
  it('keeps well-formed placements, once each', () => {
    const docs = [{ slug: 'plan', about: ['/checkout', 'Pay'] }, { slug: 'plan', about: [] }, { slug: 'brief' }];
    expect(parsePlaceDocs({ docs })).toEqual([
      { slug: 'plan', about: ['/checkout', 'Pay'] },
      { slug: 'brief', about: [] },
    ]);
  });

  it('leaves out what could not name a file, and pages that are not text', () => {
    const docs = [{ slug: '../board' }, { slug: 'Plan' }, 'plan', { slug: 'ok', about: [3, '', 'a\nb', '/x'] }];
    expect(parsePlaceDocs({ docs })).toEqual([{ slug: 'ok', about: ['/x'] }]);
    expect(parsePlaceDocs(null)).toEqual([]);
    expect(parsePlaceDocs({ docs: 'plan' })).toEqual([]);
  });

  it('keeps the id a request carries, if it is text', () => {
    const docs = [
      { slug: 'a', id: 'r1' },
      { slug: 'b', id: 7 },
      { slug: 'c', id: '' },
    ];
    expect(parsePlaceDocs({ docs })).toEqual([
      { slug: 'a', about: [], id: 'r1' },
      { slug: 'b', about: [] },
      { slug: 'c', about: [] },
    ]);
  });
});
