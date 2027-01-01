// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { radiusMedia } from './radiusMedia.ts';

function page(css: string): Element {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = '<div class="card"></div>';
  return document.body.firstElementChild as Element;
}
const said = (css: string) => radiusMedia(page(css), 20_000);

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('the width query that sets an element’s radius', () => {
  it('is named whether or not it holds now, for the shorthand or a corner', () => {
    expect(said('@media (min-width: 9999px) { .card { border-radius: 4px } }')).toBe('(min-width: 9999px)');
    expect(said('@media (min-width: 1px) { .card { border-top-left-radius: 4px } }')).toBe('(min-width: 1px)');
  });

  it('is none where no query sets a radius on this element', () => {
    expect(said('.card { border-radius: 8px }')).toBeUndefined();
    expect(said('@media (min-width: 1px) { .card { color: red } }')).toBeUndefined();
    expect(said('@media (min-width: 1px) { .other { border-radius: 4px } }')).toBeUndefined();
  });

  it('is none for a query that says nothing of width', () => {
    expect(said('@media print { .card { border-radius: 0 } }')).toBeUndefined();
    expect(said('@media (prefers-color-scheme: dark) { .card { border-radius: 0 } }')).toBeUndefined();
  });

  it('is none for a rule the rest of the page always beats', () => {
    const css = '.card { border-radius: 8px !important } @media (min-width: 1px) { .card { border-radius: 4px } }';
    expect(said(css)).toBeUndefined();
  });
});
