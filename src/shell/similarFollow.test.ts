import { describe, expect, it } from 'vitest';
import type { ElementSelection } from './selection.ts';
import { SimilarCounts } from './similarCounts.ts';
import { followAcrossLoad, followedPick, followReplaced } from './similarFollow.ts';

const like = { tag: 'article', classes: ['card'], loose: [], own: ['card'], shape: 'h2' };
const selected = (id: string, likeness = like, frameId = 'a') =>
  ({
    kind: 'element',
    frameId,
    el: { id, page: '/', selector: '.card', text: 't', html: '<article>', likeness },
  }) as unknown as ElementSelection;

const looking = () => {
  const counts = new SimilarCounts();
  counts.start(selected('1'), 0);
  return counts;
};

describe('followAcrossLoad', () => {
  it('asks the page that loaded to find the element again, only if it is the one looked from', () => {
    const counts = looking();
    expect(followAcrossLoad(counts, selected('1'), 'b')).toBeNull();
    expect(followAcrossLoad(counts, selected('2'), 'a')).toBeNull();
    expect(followAcrossLoad(counts, null, 'a')).toBeNull();
    expect(followAcrossLoad(counts, selected('1'), 'a')).toEqual({
      type: 'select-anchored',
      selector: '.card',
      text: 't',
      html: '<article>',
    });
    expect(counts.following()).toBe('a');
    // The screen isn't counted until its element is picked, or it would count it among the others.
    expect(counts.ask('a')).toBeNull();
    expect(counts.ask('b')).not.toBeNull();
  });
});

describe('followReplaced', () => {
  it('asks the page for the one put in the element’s place, only if it is the one looked from', () => {
    const counts = looking();
    expect(followReplaced(counts, selected('2'), 'a')).toBeNull();
    expect(counts.following()).toBeNull();
    expect(followReplaced(counts, selected('1'), 'a')).toMatchObject({ type: 'select-anchored', replaced: true });
    expect(counts.following()).toBe('a');
  });
});

describe('followedPick', () => {
  const followed = () => {
    const counts = looking();
    followAcrossLoad(counts, selected('1'), 'a');
    return counts;
  };

  it('carries the counts to the element found, asking only its screen when it looks as it did', () => {
    const counts = followed();
    const before = counts.ask()?.requestId;
    expect(followedPick(counts, selected('2'), false)).toEqual({ all: false });
    expect(counts.subject()?.elementId).toBe('2');
    expect(counts.ask('a')?.requestId).toBe(before);
    expect(counts.following()).toBeNull();
  });

  it('counts everything afresh when it looks different', () => {
    const counts = followed();
    const before = counts.ask()?.requestId;
    expect(followedPick(counts, selected('2', { ...like, shape: 'h3' }), false)).toEqual({ all: true });
    expect(counts.ask()?.requestId).not.toBe(before);
  });

  it('is not a click, nor a pick in another screen', () => {
    const counts = followed();
    expect(followedPick(counts, selected('2'), true)).toBeNull();
    expect(followedPick(counts, selected('2', like, 'b'), false)).toBeNull();
    expect(counts.subject()?.elementId).toBe('1');
  });
});
