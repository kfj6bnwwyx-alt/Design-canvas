import { describe, expect, it } from 'vitest';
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

  it('goes on when the page stops right after its head', () => {
    const rw = new PageRewriter(rewrite);
    expect(rw.push('<html><head>')).toContain('data-canvas-inspector');
  });

  it("doesn't add it twice to a page that has it", () => {
    const once = whole('<html><head><title>t</title></head>');
    for (let at = 0; at <= once.length; at++) {
      if (once.slice(0, at).endsWith('<head>')) continue;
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
