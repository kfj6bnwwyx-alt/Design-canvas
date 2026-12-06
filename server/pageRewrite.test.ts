import { describe, expect, it } from 'vitest';
import { cpuTime } from '../scripts/cpuTime.ts';
import { disarmedDraft } from './draftHtml.ts';
import { injectInspector, localizeLinks } from './inject.ts';
import { HEAD_SCAN, PageRewriter, type Rewrite } from './pageRewrite.ts';

/** Pages whose place for the inspector is hard to find, as the buffered path was checked on. */
const PAGES = [
  '<html><head lang="x"><title>t</title></head></html>',
  '<html><body>x</body></html>',
  '<p>x</p>',
  '<header>x</header>',
  '<!-- <head> --><html><head><title>t</title></head></html>',
  '<html><!-- <head> --><head></head></html>',
  '<head></head><p>data-canvas-inspector</p>',
  `<html data-x='<head><meta http-equiv="refresh" content="0">'>`,
  `<html data-x="<HEAD lang='x'>"><head><title>t</title></head></html>`,
  '<html data-x=<head>><head></head></html>',
  `<!doctype html><meta name='<head>'><head></head>`,
  `</p data-x='<head>'><html><head></head></html>`,
  '<!x <head> ><html><head></head></html>',
  '<title><head></title><p>x</p>',
  '<!--><head></head>',
  '<!---><head></head>',
  '<plaintext><head></plaintext><head>',
  '<!doctype html><html><script>grab()</script><head><title>x</title></head></html>',
  '<!doctype html><html><body><script>a</script><svg><head></head></svg></body></html>',
  '<!doctype html><title>x</title><script>1</script>',
  '<!-- hi --><!DOCTYPE html>\n<p>x',
  '\xEF\xBB\xBF<!doctype html><p>x',
  '﻿<p>x',
  '<!doctype html>Hello<head></head>',
  '</><!doctype html><p>x',
  '</ x><!doctype html><p>x',
  '</"a"><!doctype html><p>x',
  '</1><!doctype html><p>x',
  '<!doctype html><html lang="en"><html class="x"><head><title>t</title></head>',
  '<script>x</script><html><head></head>',
  '<!doctype html><noscript><head></head></noscript><head></head>',
  '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8"><base href="/app/">\n<script nonce="abc">1</script></head><body>x</body></html>',
  '<?xml version="1.0"?><html><head></head></html>',
  '   \n\t<html>  <head>',
  '<html',
  '<!--',
  '',
  '\xEF\xBB',
  '<head',
];

const rewrite: Rewrite = { shellPort: 4400, early: true };
const whole = (page: string) => injectInspector(page, 4400, { early: true });

/** The page fed in `pieces`, and everything that came out. */
function streamed(pieces: string[], r = rewrite) {
  const rw = new PageRewriter(r);
  return pieces.map((p) => rw.push(p)).join('') + rw.end();
}

describe('PageRewriter', () => {
  it.each(PAGES.map((p) => [JSON.stringify(p).slice(0, 60), p]))(
    'gives what the whole page gives, split anywhere: %s',
    (_, page) => {
      for (let at = 0; at <= page.length; at++) {
        expect(streamed([page.slice(0, at), page.slice(at)])).toBe(whole(page));
      }
      expect(streamed([...page])).toBe(whole(page));
    },
  );

  it("does the same for drafts' pages", () => {
    const page = disarmedDraft(`<html data-x='<head><meta http-equiv="refresh" content="0">'>`);
    for (let at = 0; at <= page.length; at++) expect(streamed([page.slice(0, at), page.slice(at)])).toBe(whole(page));
  });

  it('gives out the head with the inspector as soon as the head is seen, before the rest comes', () => {
    const rw = new PageRewriter(rewrite);
    expect(rw.push('<!doctype html><html><he')).toBe('');
    const first = rw.push('ad><title>t</title>');
    expect(first).toBe(whole('<!doctype html><html><head><title>t</title>'));
    expect(rw.push('<body>streaming…')).toBe('<body>streaming…');
  });

  it('waits for one more byte when the page stops right after its head, then goes on', () => {
    const rw = new PageRewriter(rewrite);
    expect(rw.push('<html><head>')).toBe('');
    expect(rw.push('<')).toBe('');
    expect(rw.push('m')).toBe(whole('<html><head><m'));
  });

  it("doesn't add it twice to a page that has it", () => {
    const once = whole('<html><head><title>t</title></head>');
    for (let at = 0; at <= once.length; at++) {
      expect(streamed([once.slice(0, at), once.slice(at)])).toBe(once);
    }
  });

  it('stops looking past a bound, and decides on what has come in', () => {
    const rw = new PageRewriter(rewrite);
    const comment = `<!--${'x'.repeat(HEAD_SCAN)}`;
    expect(rw.push(comment)).toBe(whole(comment));
  });

  it("rewrites a reviewed site's links to itself, a tag cut anywhere", () => {
    const origin = 'https://site.example';
    const page = `<html><head></head><body><a class="x" href="${origin}/a">a</a> <a href='${origin}'>b</a></body></html>`;
    const want = injectInspector(localizeLinks(page, origin), 4400);
    const r = { shellPort: 4400, early: false, localizeFrom: origin };
    for (let at = 0; at <= page.length; at++) expect(streamed([page.slice(0, at), page.slice(at)], r)).toBe(want);
  });
});

describe('random pages, split at random', () => {
  /** Pieces of markup where the place for the inspector is easy to get wrong, put together at random. */
  const BITS = [
    '<head>',
    '<HEAD lang=x>',
    '<html>',
    '<html a=">">',
    "<html b='>' c=d>",
    '</head>',
    '<body>',
    '<p>',
    'x',
    ' ',
    '\n',
    '<!doctype html>',
    '<!DOCTYPE x>',
    '<!-- c -->',
    '<!-->',
    '<!--->',
    '<!-- -- --!>',
    '<?x?>',
    '</ x>',
    '</>',
    '<>',
    '< ',
    '<',
    '>',
    '"',
    "'",
    '=',
    '/',
    '<a',
    ' b',
    '=">"',
    "='<head>'",
    '<title>t</title>',
    '<meta x=y/>',
    '<script src="/__canvas/inspector.js" data-canvas-inspector defer></script>',
    '<script src="/__canvas/early.js" data-canvas-early></script>',
    '﻿',
    '\xEF\xBB\xBF',
  ];

  /** A generator of numbers in [0, 1) that gives the same ones each run (mulberry32). */
  const seeded = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const SITE = 'https://site.test';
  /** A random page of `BITS` with links to the reviewed site, and the pieces it comes in. */
  const randomPage = (pick: (n: number) => number) => {
    const bits = [...BITS, `<a href="${SITE}/x">`, `<a  href='${SITE}'>`, '<script', '<!--', '-->'];
    const page = Array.from({ length: 1 + pick(14) }, () => bits[pick(bits.length)]).join('');
    const pieces: string[] = [];
    for (let i = 0; i < page.length; ) {
      const size = 1 + pick(8);
      pieces.push(page.slice(i, i + size));
      i += size;
    }
    return { page, pieces };
  };

  // Seeds 11 and 23 are the review's, which found a site under review given a second set of the canvas's scripts.
  it.each([
    [7, false],
    [7, true],
    [11, false],
    [11, true],
    [23, false],
    [23, true],
  ])('gives what the whole page gives, for 20,000 of them (seed %i, under review: %s)', (seed, review) => {
    const random = seeded(seed);
    const pick = (n: number) => Math.floor(random() * n);
    const r: Rewrite = { ...rewrite, localizeFrom: review ? SITE : undefined };
    for (let n = 0; n < 20_000; n++) {
      const { page, pieces } = randomPage(pick);
      const want = whole(review ? localizeLinks(page, SITE) : page);
      expect(streamed(pieces, r), JSON.stringify(pieces)).toBe(want);
    }
  });
});

describe('finding the place, in time that grows with the page', () => {
  /** How long feeding `page` in `size` pieces takes, in ms of CPU time (`cpuTime`), checking it comes out as the whole page would. */
  const feed = (page: string, size: number) => {
    const rw = new PageRewriter(rewrite);
    let out = '';
    const took = cpuTime(() => {
      for (let i = 0; i < page.length; i += size) out += rw.push(page.slice(i, i + size));
      out += rw.end();
    });
    expect(out).toBe(whole(page));
    return took;
  };
  /** The CPU time is the guard; the timeout by the clock is only a backstop, as a busy machine is slow by the clock. */
  const BACKSTOP = 60_000;

  it.each([
    ['many comments before <html>', `<!doctype html>${'<!-- c -->'.repeat(100_000)}<html><head></head></html>`],
    ['many tags with no head', `<!doctype html>${'<!-- c -->'.repeat(50_000)}<link rel="preload" href="/a.js">`],
    ['many blank lines', `<!doctype html>\n${'   \n'.repeat(200_000)}<html><head></head></html>`],
    ['one long comment', `<!doctype html><!--${' <b> x'.repeat(150_000)} --><html><head></head></html>`],
    ['one long attribute', `<!doctype html><html data-x="${'> '.repeat(400_000)}"><head></head></html>`],
  ])(
    '%s, 1 KB at a time',
    (_, page) => {
      expect(feed(page, 1024)).toBeLessThan(1500);
    },
    BACKSTOP,
  );

  // A `>` in every value, so every piece has one, and none of them ends the tag.
  const quoted = `<!doctype html><html${' a=">"'.repeat(170_000)}><head></head></html>`;
  it.each([16, 256, 1400])(
    'a tag with a > in each of many quoted values, %i bytes at a time',
    (size) => {
      expect(feed(quoted, size)).toBeLessThan(1000);
    },
    BACKSTOP,
  );

  it(
    'a long comment, 64 bytes at a time',
    () => {
      const page = `<!doctype html><!--${' <b> x'.repeat(150_000)} --><html><head></head></html>`;
      expect(feed(page, 64)).toBeLessThan(1500);
    },
    BACKSTOP,
  );
});
