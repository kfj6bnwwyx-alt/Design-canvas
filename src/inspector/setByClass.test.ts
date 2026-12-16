// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { NAME_PROPS } from '../shared/elementMap.ts';
import { classesSetting } from './setByClass.ts';

function page(css: string, body: string): Element {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = body;
  return document.body.firstElementChild as Element;
}
const setBy = (el: Element) => classesSetting(el, NAME_PROPS, 20_000);

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('the class that set a value', () => {
  it('is the element’s own class whose rule declares it, for the prop and for a shorthand holding it', () => {
    const el = page(
      '.pill { border-radius: 9999px } .text-lg { font-size: 18px } .flex { display: flex; gap: 8px }',
      '<a class="pill text-lg flex"></a>',
    );
    expect(setBy(el)).toEqual({ 'border-radius': 'pill', 'font-size': 'text-lg', display: 'flex', gap: 'flex' });
  });

  it('takes the stronger selector, and of two alike the later rule', () => {
    const later = page('.a { color: red } .b { color: blue }', '<p class="a b"></p>');
    expect(setBy(later).color).toBe('b');
    const stronger = page('.a { color: red } p.b { color: blue }', '<p class="a b"></p>');
    // `p.b` is the strongest, but ends in a tag and a class, not in a class alone: no class is named.
    expect(setBy(stronger).color).toBeUndefined();
    const heavier = page('.a.c { color: red } .b { color: blue }', '<p class="a b c"></p>');
    expect(setBy(heavier).color).toBeUndefined();
  });

  it('reads a class at the end of a descendant selector, and an escaped one from a utility framework', () => {
    const el = page(
      '.card .title { font-weight: 700 } .md\\:p-3 { opacity: 0.5 }',
      '<div class="card"><h2 class="title md:p-3"></h2></div>',
    );
    const title = document.querySelector('h2') as Element;
    expect(el).toBeTruthy();
    expect(setBy(title)).toEqual({ 'font-weight': 'title', opacity: 'md:p-3' });
  });

  it('names none when the element’s inline style sets it, or the rule names the element another way', () => {
    const el = page(
      '.a { color: red } #x { text-align: center } div { display: grid }',
      '<p id="x" class="a" style="color: blue"></p>',
    );
    expect(setBy(el)).toEqual({});
  });

  it('names no class the element doesn’t have, or a pseudo-class', () => {
    const el = page(
      '.a:hover { color: red } .gone p { color: blue } .b { opacity: 1 }',
      '<div class="gone"><p class="b"></p></div>',
    );
    expect(setBy(document.querySelector('p') as Element)).toEqual({ opacity: 'b' });
    expect(el).toBeTruthy();
  });

  it('names the class behind each side of the padding and margin, by the shorthand or the side’s own', () => {
    const el = page(
      '.p-4 { padding: 16px } .pt-1 { padding-top: 4px } .mx-2 { margin-left: 8px; margin-right: 8px }',
      '<p class="p-4 pt-1 mx-2"></p>',
    );
    expect(setBy(el)).toEqual({
      'padding-top': 'pt-1',
      'padding-right': 'p-4',
      'padding-bottom': 'p-4',
      'padding-left': 'p-4',
      'margin-right': 'mx-2',
      'margin-left': 'mx-2',
    });
  });

  it('names the class whose `!important` rule wins over a heavier one, and over the element’s own normal inline style', () => {
    const el = page(
      '.imp { color: red !important } .card .heavy { color: blue } .pad { padding: 4px !important }',
      '<div class="card"><p class="imp heavy pad" style="padding: 9px; opacity: 0.5"></p></div>',
    );
    const p = document.querySelector('p') as Element;
    expect(el).toBeTruthy();
    expect(setBy(p)).toMatchObject({ color: 'imp', 'padding-top': 'pad', 'padding-left': 'pad' });
    expect(setBy(p).opacity).toBeUndefined();
  });

  it('names none when the inline style is `!important`', () => {
    const el = page('.imp { color: red !important }', '<p class="imp" style="color: blue !important"></p>');
    expect(setBy(el)).toEqual({});
  });
});
