import { describe, expect, it } from 'vitest';
import { kindOf, sameKind } from './elementKind.ts';

const same = (a: string, b: string, changed?: string[]) => {
  const [want, got] = [kindOf(a), kindOf(b)];
  return !!want && !!got && sameKind(want, got, changed);
};

describe('kindOf', () => {
  it('reads the tag and the classes a project wrote, whatever else the tag has', () => {
    expect(kindOf('<h1 id="t" class="title  big ng-dirty" data-id="7">Order #7</h1>')).toEqual({
      tag: 'h1',
      classes: ['title', 'big'],
    });
    expect(kindOf('<br>')).toEqual({ tag: 'br', classes: [] });
    expect(kindOf('<li data-class="x">a</li>')).toEqual({ tag: 'li', classes: [] });
    expect(kindOf('<p title="a > b" class="[&amp;&gt;b]:p-2">')).toEqual({ tag: 'p', classes: ['[&>b]:p-2'] });
  });

  it('is unknown for a tag cut short, and for no html', () => {
    expect(kindOf('<h1 style="color: red" class="tit…')).toBeNull();
    expect(kindOf('')).toBeNull();
    expect(kindOf(undefined)).toBeNull();
  });
});

describe('sameKind', () => {
  it('compares the tag and the classes, in any order, and nothing else', () => {
    expect(same('<h1 class="a b" id="1">', '<h1 id="2" class="b a">')).toBe(true);
    expect(same('<h1 class="a">', '<h2 class="a">')).toBe(false);
    expect(same('<h1 class="a">', '<h1 class="a b">')).toBe(false);
    expect(same('<h1 class="a b">', '<h1 class="a">')).toBe(false);
  });

  it('lets the classes an edit replaced be gone, and others be there, but no class besides', () => {
    expect(same('<h1 class="title py-3">', '<h1 class="title pt-4 pb-3">', ['py-3'])).toBe(true);
    expect(same('<h1 class="title py-3">', '<h1 class="pt-4">', ['py-3'])).toBe(false);
    // The change went into a class of its own.
    expect(same('<h1 class="title">', '<h1 class="title title-tall">', [])).toBe(true);
  });
});
