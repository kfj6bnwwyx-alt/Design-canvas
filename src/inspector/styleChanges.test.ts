// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { markOwnSheet } from './embedShield.ts';
import { StyleChanges } from './styleChanges.ts';

/** Mutation records are delivered in a microtask. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// A link can't load a file here; it still is a stylesheet link.
(
  window as unknown as { happyDOM: { settings: { handleDisabledFileLoadingAsSuccess: boolean } } }
).happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;

let seen: number[] = [];
let watch: StyleChanges;

beforeEach(() => {
  document.head.innerHTML = '<style id="s">a{color:red}</style><link id="l" rel="stylesheet" href="/a.css">';
  document.body.innerHTML = '<p>hi</p>';
  document.adoptedStyleSheets = [];
  seen = [];
  watch = new StyleChanges(document, (count) => seen.push(count));
  watch.start();
});
afterEach(() => watch.stop());

describe('StyleChanges', () => {
  it('counts a style element added', async () => {
    document.head.append(document.createElement('style'));
    await settle();
    expect(seen).toEqual([1]);
  });

  it('counts a style element removed', async () => {
    document.getElementById('s')?.remove();
    await settle();
    expect(seen).toEqual([1]);
  });

  it('counts a style whose text changed, however it is written', async () => {
    const style = document.getElementById('s') as HTMLStyleElement;
    style.textContent = 'a{color:blue}';
    await settle();
    (style.firstChild as Text).data = 'a{color:green}';
    await settle();
    expect(seen).toEqual([1, 2]);
  });

  it('counts a stylesheet link added, removed or pointed elsewhere', async () => {
    const link = document.getElementById('l') as HTMLLinkElement;
    link.setAttribute('href', '/a.css?t=2');
    await settle();
    link.remove();
    await settle();
    const added = document.createElement('link');
    added.rel = 'stylesheet';
    added.href = '/b.css';
    document.head.append(added);
    await settle();
    expect(seen).toEqual([1, 2, 3]);
  });

  it('counts a burst of changes once', async () => {
    const style = document.getElementById('s') as HTMLStyleElement;
    style.textContent = 'a{}';
    style.textContent = 'b{}';
    document.head.append(document.createElement('style'));
    await settle();
    expect(seen).toEqual([1]);
  });

  it('ignores a page that only changes its tree', async () => {
    document.body.append(document.createElement('div'));
    document.head.append(document.createElement('meta'));
    document.head.append(document.createElement('title'));
    document.getElementById('l')?.setAttribute('data-x', '1');
    (document.body.firstChild as HTMLElement).textContent = 'changed';
    await settle();
    expect(seen).toEqual([]);
  });

  it('ignores a link that is no stylesheet', async () => {
    const icon = document.createElement('link');
    icon.rel = 'icon';
    icon.href = '/x.png';
    document.head.append(icon);
    await settle();
    expect(seen).toEqual([]);
  });

  it('notices adopted sheets replaced when asked, never the canvas’s own', () => {
    expect(watch.check()).toBe(0);
    const own = new CSSStyleSheet();
    markOwnSheet(own);
    document.adoptedStyleSheets = [own];
    expect(watch.check()).toBe(0);
    const page = new CSSStyleSheet();
    document.adoptedStyleSheets = [own, page];
    expect(watch.check()).toBe(1);
    expect(watch.check()).toBe(1);
    document.adoptedStyleSheets = [own];
    expect(watch.check()).toBe(2);
  });

  it('tells the board of an adopted change it found by being asked', () => {
    document.adoptedStyleSheets = [new CSSStyleSheet()];
    watch.check();
    expect(seen).toEqual([1]);
  });

  it('stops watching', async () => {
    watch.stop();
    document.head.append(document.createElement('style'));
    await settle();
    expect(seen).toEqual([]);
  });
});
