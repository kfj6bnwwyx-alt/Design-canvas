// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { idOfHref, jumpTo } from './markdownJump.ts';

const page = (html: string) => {
  document.body.innerHTML = `<div id="root">${html}</div>`;
  return document.getElementById('root') as HTMLElement;
};

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('idOfHref', () => {
  it('drops the hash', () => {
    expect(idOfHref('#intro')).toBe('intro');
    expect(idOfHref('#')).toBe('');
  });
});

describe('jumpTo', () => {
  it('scrolls the element that holds the id to the top and says so', () => {
    const root = page('<h2 data-md-id="intro">Intro</h2><h2 data-md-id="end">End</h2>');
    const scroll = vi.fn();
    for (const el of root.querySelectorAll('h2')) el.scrollIntoView = scroll;
    expect(jumpTo(root, 'end')).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(scroll.mock.contexts[0]).toBe(root.querySelectorAll('h2')[1]);
  });

  it('is false, and scrolls nothing, when no element has the id or there is no reader', () => {
    const root = page('<h2 data-md-id="intro">Intro</h2>');
    const scroll = vi.fn();
    root.querySelector('h2')!.scrollIntoView = scroll;
    expect(jumpTo(root, 'missing')).toBe(false);
    expect(jumpTo(root, '')).toBe(false);
    expect(jumpTo(null, 'intro')).toBe(false);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("matches the id exactly, and not the page's own id attribute", () => {
    const root = page('<h2 id="intro">Page id</h2><h2 data-md-id="intro-2">Other</h2>');
    expect(jumpTo(root, 'intro')).toBe(false);
    expect(jumpTo(root, 'intro-')).toBe(false);
  });

  it('does not treat an id as a selector, so a hostile one finds nothing and throws nothing', () => {
    const root = page('<h2 data-md-id="a">A</h2>');
    expect(jumpTo(root, '"] , [data-md-id="a')).toBe(false);
    expect(jumpTo(root, '*')).toBe(false);
  });

  it("stays inside the reader it is given: another document's heading with the same id is not its own", () => {
    document.body.innerHTML =
      '<div id="one"><h2 data-md-id="intro">1</h2></div><div id="two"><h2 data-md-id="intro">2</h2></div>';
    const one = document.getElementById('one') as HTMLElement;
    const two = document.getElementById('two') as HTMLElement;
    const scrolled: string[] = [];
    for (const h of document.querySelectorAll('h2')) h.scrollIntoView = () => scrolled.push(h.textContent ?? '');
    expect(jumpTo(two, 'intro')).toBe(true);
    expect(jumpTo(one, 'intro')).toBe(true);
    expect(scrolled).toEqual(['2', '1']);
  });
});
