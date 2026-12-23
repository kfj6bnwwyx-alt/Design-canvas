import { describe, expect, it } from 'vitest';
import { couldNameBody, couldNameRoot } from './rootSelector.ts';

describe('couldNameRoot', () => {
  it('takes a class, an attribute, the root or html with either, and a list with one of them', () => {
    for (const s of [
      '.dark',
      '[data-theme="dark"]',
      ':root.dark',
      'html[data-theme=dark]',
      'HTML.dark',
      '.dark, .theme-dark',
      '.card .x, .dark',
      ':root:not(.light)',
      'html:has(#dark:checked)',
      ':where(.dark, [data-mode="a b"])',
      '[data-x="a,b > c"]',
    ]) {
      expect(couldNameRoot(s), s).toBe(true);
    }
  });

  it('refuses a combinator, another element, a pseudo-element, a passing state and unbalanced text', () => {
    for (const s of [
      '.dark .card',
      '.dark > .card',
      '.a + .b',
      '.a ~ .b',
      'body.dark',
      'div',
      '.dark::before',
      ':root:hover',
      '.dark:focus-within',
      '.dark)',
      '[data-x="a',
      '',
    ]) {
      expect(couldNameRoot(s), s).toBe(false);
    }
  });
});

describe('couldNameBody', () => {
  it('takes the body, alone or with its own class or attribute, under the root', () => {
    for (const s of ['body', 'body.night', 'body[data-mode="a b"]', 'html.dark body', ':root > body', 'html, body']) {
      expect(couldNameBody(s), s).toBe(true);
    }
  });

  it('leaves out what is not the body itself', () => {
    for (const s of ['.night', 'body .card', 'body > div', '.x body::before', 'body:hover', 'bodycopy']) {
      expect(couldNameBody(s), s).toBe(false);
    }
  });
});
