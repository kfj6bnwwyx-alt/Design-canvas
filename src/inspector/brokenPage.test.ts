// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { brokenPage, loadStatus, navigationStatus } from './brokenPage.ts';

const skip = (el: Element) => el.localName.startsWith('canvas-inspector');
const navigation = (responseStatus?: number, name = location.href) =>
  vi
    .spyOn(performance, 'getEntriesByType')
    .mockReturnValue(responseStatus === undefined ? [] : ([{ responseStatus, name }] as never));

/** Where the page was as the inspector loaded: the proxy's mark is for this address. */
const START = location.href;

afterEach(() => {
  vi.restoreAllMocks();
  history.replaceState(null, '', START);
  document.documentElement.removeAttribute('id');
  document.head.innerHTML = '';
});

const broken = (markup: string) => {
  document.body.innerHTML = markup;
  return brokenPage(document, skip);
};

describe('navigationStatus', () => {
  it("reads the status the browser got for the page's own load", () => {
    navigation(500);
    expect(navigationStatus(document)).toBe(500);
  });

  it("falls back to the status the canvas's proxy marked on the inspector's tag, where the browser doesn't say", () => {
    navigation();
    document.head.innerHTML = '<script data-canvas-inspector data-page-status="502"></script>';
    expect(navigationStatus(document)).toBe(502);
    navigation(0);
    expect(navigationStatus(document)).toBe(502);
  });

  it('is null when neither says', () => {
    navigation();
    expect(navigationStatus(document)).toBeNull();
  });
});

describe('loadStatus, which a snapshot carries', () => {
  it('is what the browser or the proxy says, else a success: the proxy marks every error it serves to a screen', () => {
    navigation(401);
    expect(loadStatus(document)).toBe(401);
    navigation();
    expect(loadStatus(document)).toBe(200);
    document.head.innerHTML = '<script data-canvas-inspector data-page-status="404"></script>';
    expect(loadStatus(document)).toBe(404);
  });

  it('is null once the page has gone elsewhere in itself, where its load says nothing of what it shows', () => {
    navigation();
    history.pushState(null, '', '/app/orders');
    expect(loadStatus(document)).toBeNull();
    navigation(200, START);
    expect(loadStatus(document)).toBeNull();
  });
});

describe('brokenPage', () => {
  it('passes an ordinary page', () => {
    navigation(200);
    expect(broken('<h1>Good app</h1>')).toBeNull();
  });

  it('refuses a page whose own load was a server error, whatever it shows', () => {
    navigation(500);
    expect(broken('<h1>Internal Server Error</h1>')).toBe('status');
  });

  it("leaves a 4xx to the server, which knows whether it would replace a good one (a designed 404 doesn't)", () => {
    navigation(404);
    expect(broken('<h1>Lost? Here is the way home</h1>')).toBeNull();
  });

  it("goes by the load's status only while the page is still at the address it loaded", () => {
    history.replaceState(null, '', '/app/nope');
    navigation(500, location.href);
    expect(broken('<h1>Something broke</h1>')).toBe('status');
    history.replaceState(null, '', '/app/nope#more');
    expect(broken('<h1>Something broke</h1>')).toBe('status');
    history.pushState(null, '', '/app/orders');
    expect(broken('<h1>Orders</h1>')).toBeNull();
  });

  it('refuses one whose load the proxy marked as an error', () => {
    navigation();
    document.head.innerHTML = '<script data-canvas-inspector data-page-status="500"></script>';
    expect(broken('<h1>We are sorry, but something went wrong.</h1>')).toBe('status');
  });

  it("refuses a dev server's error overlay", () => {
    navigation(200);
    expect(broken('<h1>Good app</h1><vite-error-overlay></vite-error-overlay>')).toBe('overlay');
  });

  it("refuses a framework's own error page, served as a success", () => {
    navigation(200);
    expect(broken('<h2>Application error: a client-side exception has occurred (see the browser console)</h2>')).toBe(
      'error-page',
    );
    expect(broken('<h2>This page couldn’t load</h2><p>Reload to try again, or go back.</p>')).toBe('error-page');
    document.documentElement.id = '__next_error__';
    expect(broken('<p>anything</p>')).toBe('error-page');
  });

  it("refuses a blank document, the canvas's own nodes and scripts aside", () => {
    navigation(200);
    expect(broken('<script>1</script><canvas-inspector-box>Box</canvas-inspector-box>')).toBe('blank');
    expect(broken('<img src="logo.png">')).toBeNull();
  });
});
