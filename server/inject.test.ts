import { describe, expect, it } from 'vitest';
import { injectInspector, wantsInjection } from './inject.ts';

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
