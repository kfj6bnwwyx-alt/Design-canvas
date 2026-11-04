import { describe, expect, it } from 'vitest';
import { injectInspector, localizeLinks, wantsInjection } from './inject.ts';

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
