// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { nestedScroller, pageCanScroll, roomToScroll, scrollerWithin } from './scroll.ts';

/** happy-dom has no layout: give a box the scroll metrics a browser would. */
function metrics(
  el: Element,
  m: Partial<
    Record<'scrollTop' | 'scrollHeight' | 'clientHeight' | 'scrollLeft' | 'scrollWidth' | 'clientWidth', number>
  >,
) {
  for (const [k, v] of Object.entries(m)) Object.defineProperty(el, k, { value: v, configurable: true });
}

beforeEach(() => {
  document.body.innerHTML = `
    <div id="list" style="overflow-y: auto">
      <div id="row"><span id="label">Row</span></div>
    </div>
    <div id="clip" style="overflow: hidden"><span id="inside">x</span></div>
    <p id="plain">text</p>`;
});

const $ = (id: string) => document.getElementById(id) as HTMLElement;

describe('roomToScroll', () => {
  it('checks the end it would move towards', () => {
    expect(roomToScroll(0, 500, 100, 10)).toBe(true);
    expect(roomToScroll(0, 500, 100, -10)).toBe(false);
    expect(roomToScroll(400, 500, 100, 10)).toBe(false);
    expect(roomToScroll(400, 500, 100, -10)).toBe(true);
  });
  it('treats content that fits (or nearly) as not scrollable', () => {
    expect(roomToScroll(0, 100, 100, 10)).toBe(false);
    expect(roomToScroll(0, 100.4, 100, 10)).toBe(false);
  });
  it('measures right-to-left positions by distance', () => {
    expect(roomToScroll(-400, 500, 100, 10)).toBe(false);
    expect(roomToScroll(-200, 500, 100, 10)).toBe(true);
  });
});

describe('nestedScroller', () => {
  it('finds the scroll box around the target while it can still move that way', () => {
    metrics($('list'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    expect(nestedScroller($('label'), 0, 40)).toBe($('list'));
    // At the top, scrolling up hands the wheel back to the canvas.
    expect(nestedScroller($('label'), 0, -40)).toBeNull();
  });

  it('hands the wheel back at the far end', () => {
    metrics($('list'), { scrollTop: 400, scrollHeight: 600, clientHeight: 200 });
    expect(nestedScroller($('label'), 0, 40)).toBeNull();
    expect(nestedScroller($('label'), 0, -40)).toBe($('list'));
  });

  it('ignores boxes that clip without scrolling, and axes they do not scroll', () => {
    metrics($('clip'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    expect(nestedScroller($('inside'), 0, 40)).toBeNull();
    metrics($('list'), { scrollLeft: 0, scrollWidth: 900, clientWidth: 200 });
    expect(nestedScroller($('label'), 40, 0)).toBeNull();
  });

  it('never returns the page itself, so a wheel over the page pans the canvas', () => {
    document.documentElement.style.overflowY = 'auto';
    metrics(document.documentElement, { scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    metrics(document.body, { scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    expect(nestedScroller($('plain'), 0, 40)).toBeNull();
    document.documentElement.style.overflowY = '';
  });

  it('looks through shadow roots', () => {
    const host = document.createElement('div');
    host.style.overflowY = 'scroll';
    document.body.append(host);
    const inner = host.attachShadow({ mode: 'open' });
    inner.innerHTML = '<span id="deep">deep</span>';
    metrics(host, { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    expect(nestedScroller(inner.getElementById('deep'), 0, 40)).toBe(host);
  });
});

describe('scrollerWithin', () => {
  it('finds a scroll box inside the container, the container included', () => {
    metrics($('list'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    expect(scrollerWithin($('label'), $('row'), 0, 40)).toBeNull();
    expect(scrollerWithin($('label'), $('list'), 0, 40)).toBe($('list'));
  });

  it('looks no further than the container', () => {
    metrics($('list'), { scrollTop: 0, scrollHeight: 600, clientHeight: 200 });
    expect(scrollerWithin($('label'), $('row'), 0, 40)).toBeNull();
  });
});

describe('pageCanScroll', () => {
  const page = (m: Parameters<typeof metrics>[1]) => metrics(document.documentElement, m);

  it('is false for a page that fits its window', () => {
    page({ scrollTop: 0, scrollHeight: 800, clientHeight: 800 });
    expect(pageCanScroll(document, 0, 40)).toBe(false);
  });

  it('is true for a taller page that has room that way', () => {
    page({ scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    expect(pageCanScroll(document, 0, 40)).toBe(true);
    expect(pageCanScroll(document, 0, -40)).toBe(false);
  });

  it('is false while the page hides its overflow, as behind a modal', () => {
    page({ scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    document.body.style.overflowY = 'hidden';
    expect(pageCanScroll(document, 0, 40)).toBe(false);
    document.body.style.overflowY = '';
  });
});

describe('pageCanScroll, when the body is the scroller', () => {
  const html = document.documentElement;
  const reset = () => {
    html.style.overflowY = '';
    document.body.style.overflowY = '';
    metrics(html, { scrollTop: 0, scrollHeight: 800, clientHeight: 800 });
    metrics(document.body, { scrollTop: 0, scrollHeight: 800, clientHeight: 800 });
  };

  it('scrolls a body that scrolls itself inside a page that holds still, as app shells do', () => {
    reset();
    html.style.overflowY = 'hidden';
    document.body.style.overflowY = 'auto';
    metrics(document.body, { scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    expect(pageCanScroll(document, 0, 40)).toBe(true);
    expect(pageCanScroll(document, 0, -40)).toBe(false);
    reset();
  });

  it('does not count a body whose overflow is the page’s own', () => {
    reset();
    document.body.style.overflowY = 'auto';
    metrics(document.body, { scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    expect(pageCanScroll(document, 0, 40)).toBe(false);
    reset();
  });

  it('goes by the root’s overflow when the root sets one, whatever the body clips', () => {
    reset();
    html.style.overflowY = 'auto';
    document.body.style.overflowY = 'hidden';
    metrics(html, { scrollTop: 0, scrollHeight: 3000, clientHeight: 800 });
    expect(pageCanScroll(document, 0, 40)).toBe(true);
    reset();
  });
});
