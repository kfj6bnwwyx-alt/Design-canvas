import { describe, expect, it } from 'vitest';
import { describeAnchor, parseAnchor } from './comment.ts';
import { docPinSpot } from './docPins.ts';

describe('a comment on a whole document', () => {
  it('is read back only with a name a document can have', () => {
    expect(parseAnchor({ kind: 'doc', slug: 'pricing', x: 1 })).toEqual({ kind: 'doc', slug: 'pricing' });
    expect(parseAnchor({ kind: 'doc', slug: '../secrets' })).toBeNull();
    expect(describeAnchor({ kind: 'doc', slug: 'pricing' })).toBe('Document · pricing');
  });

  it('has its pins along the top of the card, from the right, never off its left edge', () => {
    const card = { x: 100, y: 50, width: 100 };
    expect(docPinSpot(card, 0)).toEqual({ x: 170, y: 50 });
    expect(docPinSpot(card, 1)).toEqual({ x: 140, y: 50 });
    expect(docPinSpot(card, 9)).toEqual({ x: 100, y: 50 });
  });
});
