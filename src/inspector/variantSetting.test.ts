// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { variantClassesSetting } from './variantSetting.ts';

function page(css: string, body: string): Element {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = body;
  return document.body.querySelector('p') as Element;
}
const CSS_TEXT = '.p-2 { padding: 8px } .dark .dark\\:p-6 { padding: 24px }';
const set = (el: Element, resting = false) => variantClassesSetting(el, ['padding-top'], 20_000, resting);

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('the class under a variant that sets a value', () => {
  it('is named while its rule matches, and not otherwise', () => {
    expect(set(page(CSS_TEXT, '<div class="dark"><p class="p-2 dark:p-6"></p></div>'))).toEqual({
      'padding-top': 'dark:p-6',
    });
    expect(set(page(CSS_TEXT, '<div><p class="p-2 dark:p-6"></p></div>'))).toEqual({});
  });

  it('is not named when another rule wins, or the page’s inline style does', () => {
    const later = page('.dark\\:p-6 { padding: 24px } p.p-2 { padding: 8px }', '<p class="p-2 dark:p-6"></p>');
    expect(set(later)).toEqual({});
    const inline = page(CSS_TEXT, '<div class="dark"><p class="p-2 dark:p-6" style="padding: 1px"></p></div>');
    expect(set(inline)).toEqual({});
  });

  it('passes over a canvas preview', () => {
    const el = page(
      CSS_TEXT,
      '<div class="dark"><p class="p-2 dark:p-6" style="padding-top: 1px !important"></p></div>',
    );
    expect(set(el)).toEqual({ 'padding-top': 'dark:p-6' });
  });

  it('leaves out what only the pointer brings about, at rest', () => {
    const css = '.p-2 { padding: 8px } .hover\\:p-6:hover, .hover\\:p-6 { padding: 24px }';
    const el = page(css, '<p class="p-2 hover:p-6"></p>');
    expect(set(el)).toEqual({ 'padding-top': 'hover:p-6' });
    expect(set(el, true)).toEqual({});
  });
});
