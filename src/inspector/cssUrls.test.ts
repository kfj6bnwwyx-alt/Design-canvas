import { expect, it } from 'vitest';
import { cssUrls, mapCssUrls } from './cssUrls.ts';

const urls = (css: string) => cssUrls(css).map((u) => u.url);

it('finds quoted and unquoted addresses', () => {
  expect(urls(`a{background:url(a.png)} b{background:URL( "b.png" )} c{background:url('c.png')}`)).toEqual([
    'a.png',
    'b.png',
    'c.png',
  ]);
});

it('keeps commas and brackets in a quoted data address whole', () => {
  const svg = `data:image/svg+xml;utf8,<svg xmlns='x'><path d='M0,0 L(1,1)'/></svg>`;
  expect(urls(`a{background:url("${svg}"),url(b.png)}`)).toEqual([svg, 'b.png']);
});

it('undoes escapes', () => {
  expect(urls('a{background:url(x\\".png)}')).toEqual(['x".png']);
  expect(urls('a{background:url("a\\)b.png")}')).toEqual(['a)b.png']);
  expect(urls('a{background:url(\\41 .png)}')).toEqual(['A.png']);
});

it('ignores a url() in a comment or a string, and a name that only ends in url', () => {
  expect(urls(`/* url(no.png) */ a{content:"url(no.png)"; background:url(yes.png); b:myurl(no.png)}`)).toEqual([
    'yes.png',
  ]);
});

it('does not take other functions that have a string first', () => {
  expect(urls('a{src:url("f.woff2") format("woff2")} b{background:url(a b.png)}')).toEqual(['f.woff2']);
});

it('replaces only what it is told to and writes the address as one string', () => {
  const css = 'a{background:url(a.png), url(b.png)} /* url(c.png) */';
  expect(mapCssUrls(css, (u) => (u === 'a.png' ? 'data:x"y' : undefined))).toBe(
    'a{background:url("data:x\\"y"), url(b.png)} /* url(c.png) */',
  );
});
