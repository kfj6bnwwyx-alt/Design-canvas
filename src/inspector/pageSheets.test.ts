import { expect, it } from 'vitest';
import { wholeUrl, wholeUrlsInCss } from './pageSheets.ts';

const base = 'http://localhost:5173/assets/site.css';

it('makes the addresses in CSS whole against its stylesheet', () => {
  expect(wholeUrlsInCss('a{background:url(img/a.png)} b{src:url("/f.woff2")}', base)).toBe(
    'a{background:url("http://localhost:5173/assets/img/a.png")} b{src:url("http://localhost:5173/f.woff2")}',
  );
});

it('leaves data, fragments and whole addresses as they are', () => {
  const css =
    'a{background:url(data:image/png;base64,AA)} b{filter:url(#f)} c{background:url(https://cdn.example/x.png)}';
  expect(wholeUrlsInCss(css, base)).toBe(css);
  expect(wholeUrl('#f', base)).toBe('#f');
});

it('writes an address with a quote in it encoded, so it stays one string', () => {
  expect(wholeUrlsInCss('a{background:url(x\\".png)}', base)).not.toMatch(/url\("[^"]*"[^)]/);
});
