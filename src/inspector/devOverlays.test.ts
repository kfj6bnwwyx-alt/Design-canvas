// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { devOverlayShown, frameworkErrorShown } from './devOverlays.ts';

beforeEach(() => {
  document.body.innerHTML = '<h1>Good app</h1>';
});

describe('devOverlayShown', () => {
  it('is false for a page with no error overlay', () => {
    expect(devOverlayShown(document)).toBe(false);
  });

  it("sees Vite's", () => {
    const o = document.createElement('vite-error-overlay');
    o.attachShadow({ mode: 'open' }).innerHTML = '<pre>Unexpected token</pre>';
    document.body.append(o);
    expect(devOverlayShown(document)).toBe(true);
  });

  it("sees Next's portal only while it holds an error dialog", () => {
    const portal = document.createElement('nextjs-portal');
    document.body.append(portal);
    const root = portal.attachShadow({ mode: 'open' });
    root.innerHTML = '<div data-nextjs-toast>1 issue</div>';
    expect(devOverlayShown(document)).toBe(false);
    root.innerHTML = '<div data-nextjs-dialog-overlay><div data-nextjs-dialog>Unhandled Runtime Error</div></div>';
    expect(devOverlayShown(document)).toBe(true);
  });

  it("sees webpack-dev-server's, as a frame or a box", () => {
    for (const markup of [
      '<iframe id="webpack-dev-server-client-overlay"></iframe>',
      '<div id="webpack-dev-server-client-overlay"></div>',
    ]) {
      document.body.innerHTML = `<h1>Good app</h1>${markup}`;
      expect(devOverlayShown(document), markup).toBe(true);
    }
  });
});

describe('frameworkErrorShown', () => {
  afterEach(() => document.documentElement.removeAttribute('id'));

  it("sees a framework's own error page, which may come as a success", () => {
    expect(frameworkErrorShown(document)).toBe(false);
    document.body.innerHTML = '<div id="__next"><h2>Application error: a server-side exception has occurred</h2></div>';
    expect(frameworkErrorShown(document)).toBe(true);
    document.body.innerHTML = "<h1>This page couldn't load</h1>";
    expect(frameworkErrorShown(document)).toBe(true);
    document.body.innerHTML = '<p>Ours</p>';
    document.documentElement.id = '__next_error__';
    expect(frameworkErrorShown(document)).toBe(true);
  });

  it("doesn't take a page that only mentions an error further down", () => {
    document.body.innerHTML = '<h1>Docs</h1><p>Application error: a client-side exception has occurred, explained</p>';
    expect(frameworkErrorShown(document)).toBe(false);
  });
});
