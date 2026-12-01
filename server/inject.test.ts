import { type DefaultTreeAdapterMap, parse } from 'parse5';
import { describe, expect, it } from 'vitest';
import { disarmedDraft } from './draftHtml.ts';
import { atHead, injectInspector, localizeLinks, wantsInjection } from './inject.ts';

const TAG = '<script src="/__canvas/inspector.js" data-canvas-inspector defer></script>';

describe('injectInspector', () => {
  it('goes right after <head>', () => {
    expect(injectInspector('<html><head lang="x"><title>t</title></head></html>')).toBe(
      `<html><head lang="x">${TAG}<title>t</title></head></html>`,
    );
  });
  it('falls back to after <html>, then the start', () => {
    expect(injectInspector('<html><body>x</body></html>')).toBe(`<html>${TAG}<body>x</body></html>`);
    expect(injectInspector('<p>x</p>')).toBe(`${TAG}<p>x</p>`);
  });
  it('does not match <header>', () => {
    expect(injectInspector('<header>x</header>')).toBe(`${TAG}<header>x</header>`);
  });
  it('is idempotent', () => {
    const once = injectInspector('<head></head>');
    expect(injectInspector(once)).toBe(once);
  });
});

describe('atHead', () => {
  it('puts markup first in the head, passing over a <head> in a comment', () => {
    expect(atHead('<!-- <head> --><html><head><title>t</title></head></html>', '<meta>')).toBe(
      '<!-- <head> --><html><head><meta><title>t</title></head></html>',
    );
  });
});

describe('wantsInjection', () => {
  it('injects into documents and iframes only', () => {
    expect(wantsInjection({ 'sec-fetch-dest': 'document' })).toBe(true);
    expect(wantsInjection({ 'sec-fetch-dest': 'iframe' })).toBe(true);
    expect(wantsInjection({ 'sec-fetch-dest': 'empty', accept: 'text/html' })).toBe(false);
  });
  it('falls back to Accept without fetch metadata', () => {
    expect(wantsInjection({ accept: 'text/html,application/xhtml+xml' })).toBe(true);
    expect(wantsInjection({ accept: '*/*' })).toBe(false);
  });
});

describe('the shell port', () => {
  it('goes on the tag, so only the canvas can switch the inspector on', () => {
    expect(injectInspector('<head></head>', 4400)).toBe(
      '<head><script src="/__canvas/inspector.js" data-canvas-inspector data-shell-port="4400" defer></script></head>',
    );
  });
});

describe('localizeLinks', () => {
  const origin = 'https://site.example';
  it("keeps a site's links to itself in the canvas", () => {
    expect(localizeLinks('<a class="x" href="https://site.example/en/">', origin)).toBe('<a class="x" href="/en/">');
    expect(localizeLinks("<a href='https://site.example/'>", origin)).toBe("<a href='/'>");
  });

  it('leaves everything else', () => {
    for (const html of [
      '<a href="https://other.example/">',
      '<a href="https://site.example.evil.test/">',
      '<link rel="canonical" href="https://site.example/en/">',
      '<img src="https://site.example/a.png">',
    ]) {
      expect(localizeLinks(html, origin)).toBe(html);
    }
  });
});

describe('finding where the inspector goes', () => {
  it('passes over a head in a comment', () => {
    const out = injectInspector('<html><!-- <head> --><head></head></html>');
    expect(out).toContain('<!-- <head> -->');
    expect(out.indexOf('data-canvas-inspector')).toBeGreaterThan(out.indexOf('-->'));
  });

  it("isn't put off by a page that only mentions it", () => {
    expect(injectInspector('<head></head><p>data-canvas-inspector</p>')).toContain('<script src=');
  });

  it("doesn't add it twice", () => {
    const once = injectInspector('<head></head>');
    expect(injectInspector(once)).toBe(once);
  });
});

describe('a <head> written where it is not a tag', () => {
  /** The elements a browser would make, by name, with the attributes of each. */
  const tags = (html: string) => {
    const out: string[] = [];
    const visit = (n: DefaultTreeAdapterMap['node']) => {
      if ('attrs' in n) out.push([n.tagName, ...n.attrs.map((a) => a.name)].join(' '));
      if ('childNodes' in n) n.childNodes.forEach(visit);
    };
    visit(parse(html));
    return out;
  };

  it.each([
    ["an attribute of html, as a draft's served", `<html data-x='<head><meta http-equiv="refresh" content="0">'>`],
    ['an attribute of html', `<html data-x="<HEAD lang='x'>"><head><title>t</title></head></html>`],
    ['an attribute without quotes, then a real head', '<html data-x=<head>><head></head></html>'],
    ['an attribute of another element before the head', `<!doctype html><meta name='<head>'><head></head>`],
    ['an end tag', `</p data-x='<head>'><html><head></head></html>`],
    ['a bogus comment', '<!x <head> ><html><head></head></html>'],
    ['a title', '<title><head></title><p>x</p>'],
  ])('passes over one in %s', (_, html) => {
    const page = disarmedDraft(html);
    const out = injectInspector(page, 4400);
    const before = tags(page);
    const after = tags(out);
    expect(after.filter((t) => !t.startsWith('script'))).toEqual(before);
    expect(after).toContain('script src data-canvas-inspector data-shell-port defer');
  });

  it('still finds a head after a comment that closes at once', () => {
    expect(injectInspector('<!--><head></head>')).toBe(`<!--><head>${TAG}</head>`);
  });
});

it('takes everything after <plaintext> for text', () => {
  expect(atHead('<plaintext><head></plaintext><head>', '<meta>')).toBe('<meta><plaintext><head></plaintext><head>');
});
