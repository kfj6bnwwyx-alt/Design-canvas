import { describe, expect, it } from 'vitest';
import { namedPaths } from './namedPaths.ts';

const at = new URL('http://site.example/shop/pricing');
const named = (html: string) => namedPaths(html, at).sort();

describe('what a page’s markup names for its look', () => {
  it('is its stylesheets, icons and pictures, as paths without queries', () => {
    expect(
      named(`<link rel="stylesheet" href="/style.css?v=2"><link rel="icon" href="favicon.svg">
        <img src="logo.png#a" srcset="/a.png 1x, /b.png?w=2 2x"><video poster="http://site.example/poster.jpg"></video>
        <input type="image" src="/go.png"><svg><image href="/i.svg"/></svg>
        <picture><source srcset="/wide.png 800w"><img></picture>`),
    ).toEqual([
      '/a.png',
      '/b.png',
      '/go.png',
      '/i.svg',
      '/poster.jpg',
      '/shop/favicon.svg',
      '/shop/logo.png',
      '/style.css',
      '/wide.png',
    ]);
  });

  it('is what its own styles name', () => {
    expect(
      named(`<style>@import "/more.css"; a { background: url(bg.png) }</style><p style="cursor: url(/c.cur)">`),
    ).toEqual(['/c.cur', '/more.css', '/shop/bg.png']);
  });

  it('goes by the page’s base address', () => {
    expect(named('<base href="/assets/"><img src="x.png">')).toEqual(['/assets/x.png']);
  });

  it('is nothing of another origin, nor what it links to or runs', () => {
    expect(
      named(`<img src="http://elsewhere.example/x.png"><img src="data:image/png,x"><a href="/about">a</a>
        <script src="/app.js"></script><link rel="preload" as="fetch" href="/api"><iframe src="/frame"></iframe>
        <base href="http://elsewhere.example/"><form action="/send"></form>`),
    ).toEqual([]);
  });
});
