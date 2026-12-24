import { describe, expect, it } from 'vitest';
import {
  boundedReach,
  isLike,
  isLikeness,
  isSimilarReach,
  isVariant,
  type Look,
  likenessOf,
  MAX_SHAPE,
  stemOf,
} from './similar.ts';

const look = (classes: string, shape = 'h2,p', tag = 'article'): Look => ({
  tag,
  shape,
  classes: classes.split(' ').filter(Boolean),
});

describe('likenessOf', () => {
  it('asks for the tag, the classes and the shape of an element with no siblings like it', () => {
    expect(likenessOf(look('card wide'), [look('note', 'p', 'div')])).toEqual({
      tag: 'article',
      classes: ['card', 'wide'],
      loose: [],
      own: ['card', 'wide'],
      shape: 'h2,p',
    });
  });

  it('leaves out a class that only some of its siblings have, whether or not it is the one that has it', () => {
    const open = likenessOf(look('card is-open'), [look('card'), look('card')]);
    const shut = likenessOf(look('card'), [look('card is-open'), look('card')]);
    for (const like of [open, shut]) expect(like).toMatchObject({ classes: ['card'], loose: ['is-open'] });
  });

  it('pays no heed to siblings built differently, or that share less than half their classes', () => {
    const el = look('flex items-center');
    expect(likenessOf(el, [look('flex gap-4'), look('flex', 'img')])).toMatchObject({
      classes: ['flex', 'items-center'],
      loose: [],
    });
  });

  it('goes by its own classes when its siblings leave none they all have', () => {
    expect(likenessOf(look('a b'), [look('a'), look('b')])).toMatchObject({ classes: ['a', 'b'], loose: [] });
  });
});

describe('isLike', () => {
  const like = likenessOf(look('card'), [look('card is-open')]);

  it('takes the same tag, classes and shape, with or without what comes and goes, in any order', () => {
    expect(isLike(like, look('card'))).toBe(true);
    expect(isLike(like, look('is-open card'))).toBe(true);
    expect(isLike(likenessOf(look('b a'), []), look('a b'))).toBe(true);
  });

  it('refuses a class more, a class less, another tag or another shape', () => {
    expect(isLike(like, look('card promo'))).toBe(false);
    expect(isLike(like, look('is-open'))).toBe(false);
    expect(isLike(like, look('card', 'h2,p', 'section'))).toBe(false);
    expect(isLike(like, look('card', 'blockquote'))).toBe(false);
  });

  it('matches elements with no classes only to others with none', () => {
    const bare = likenessOf(look(''), [look('')]);
    expect(isLike(bare, look(''))).toBe(true);
    expect(isLike(bare, look('card'))).toBe(false);
  });
});

describe('isLikeness', () => {
  it('takes a whole description and nothing outsized or missing a part', () => {
    const like = likenessOf(look('card'), []);
    expect(isLikeness(like)).toBe(true);
    expect(isLikeness({ ...like, shape: 'x'.repeat(MAX_SHAPE + 1) })).toBe(false);
    expect(isLikeness({ ...like, classes: 'card' })).toBe(false);
    expect(isLikeness({ ...like, loose: [1] })).toBe(false);
    expect(isLikeness(null)).toBe(false);
  });
});

describe('isSimilarReach', () => {
  it('takes what a board filled past the limit is cut down to, so its edits can still be sent', () => {
    const cut = boundedReach({ count: 60, screens: 60 });
    expect(cut).toEqual({ count: 60, screens: 50, atLeast: true });
    expect(isSimilarReach(cut)).toBe(true);
    expect(boundedReach({ count: 5, screens: 2 })).toEqual({ count: 5, screens: 2 });
  });

  it('takes whole numbers of one or more, within what a board can hold', () => {
    expect(isSimilarReach({ count: 5, screens: 2 })).toBe(true);
    expect(isSimilarReach({ count: 201, screens: 1, atLeast: true })).toBe(true);
    for (const bad of [
      { count: 0, screens: 1 },
      { count: 1.5, screens: 1 },
      { count: 1e9, screens: 1 },
      { count: 5, screens: 51 },
      { count: 5 },
      { count: 5, screens: 2, atLeast: false },
      'five',
    ])
      expect(isSimilarReach(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('a sibling variant', () => {
  const like = likenessOf(look('btn btn-primary'), [look('btn btn-secondary')]);
  const bare = likenessOf(look('btn btn-primary'), []);
  const is = (classes: string) => isVariant(bare, look(classes));

  it('differs from the selection in one modifier class: swapped, added or left out', () => {
    expect(is('btn btn-danger')).toBe(true);
    expect(is('btn btn-primary btn--wide')).toBe(true);
    expect(is('btn')).toBe(true);
    expect(isVariant(likenessOf(look('card'), []), look('card card--wide'))).toBe(true);
    expect(isVariant(likenessOf(look('card:flat'), []), look('card:raised'))).toBe(true);
  });

  it('is not one with a class of no kin to the selection, two differences, another tag or shape, or none', () => {
    expect(is('btn btn-primary promo')).toBe(false);
    expect(is('btn btn-primary text-lg')).toBe(false);
    expect(is('btn link-primary')).toBe(false);
    expect(is('btn btn-danger btn--wide')).toBe(false);
    expect(is('link btn-danger')).toBe(false);
    expect(is('btn-primary btn btn')).toBe(false);
    expect(isVariant(bare, look('btn btn-danger', 'h2,p', 'a'))).toBe(false);
    expect(isVariant(bare, look('btn btn-danger', 'img'))).toBe(false);
  });

  it('counts the siblings that made a class loose, and leaves out a class that comes and goes by itself', () => {
    expect(isVariant(like, look('btn btn-secondary'))).toBe(true);
    const open = likenessOf(look('card'), [look('card is-open'), look('card')]);
    expect(isVariant(open, look('card is-open'))).toBe(false);
  });

  it('takes the stem up to the last dash or colon', () => {
    expect([stemOf('btn-primary'), stemOf('btn--ghost'), stemOf('a:b'), stemOf('card'), stemOf('-x')]).toEqual([
      'btn',
      'btn',
      'a',
      null,
      null,
    ]);
  });
});
