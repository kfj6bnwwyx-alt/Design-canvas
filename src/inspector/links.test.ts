// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { reportLinks } from './links.ts';

const happyDOM = (globalThis as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;

const page = (html: string) => {
  document.body.innerHTML = html;
};

/** What the page said, in order, as the links of each `page-links` message. */
const spy = () => {
  const said: string[][] = [];
  const send = (msg: InspectorMessage) => {
    if (msg.type === 'page-links') said.push(msg.links);
  };
  return { said, send };
};

beforeEach(() => {
  vi.useFakeTimers();
  happyDOM.setURL('http://localhost:4421/start');
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('reportLinks', () => {
  it("says the paths of the page's own links, with their query and no hash", () => {
    page('<a href="/a">A</a><a href="/b?x=1#top">B</a><a href="http://localhost:4421/c">C</a>');
    const { said, send } = spy();
    reportLinks(send)();
    expect(said).toEqual([['/a', '/b?x=1', '/c']]);
  });

  it('keeps a hash that is a route, as a hash router writes its links, and drops one that is a spot on the page', () => {
    page(
      '<a href="#/orders">O</a><a href="/#/orders/3">D</a><a href="#!/old">P</a><a href="/b#top">B</a><a href="#top">T</a>',
    );
    const { said, send } = spy();
    reportLinks(send)();
    expect(said).toEqual([['/start#/orders', '/#/orders/3', '/start#!/old', '/b', '/start']]);
  });

  it('leaves out other sites, other ports, mail and script links, and anchors without an href', () => {
    page(`
      <a href="https://example.com/x">out</a>
      <a href="http://localhost:9999/x">other port</a>
      <a href="mailto:a@example.com">mail</a>
      <a href="javascript:void(0)">script</a>
      <a>no href</a>
      <a href="/kept">kept</a>`);
    const { said, send } = spy();
    reportLinks(send)();
    expect(said).toEqual([['/kept']]);
  });

  it('says each path once however many links go to it', () => {
    page('<a href="/a">1</a><a href="/a">2</a><a href="/a#x">3</a>');
    const { said, send } = spy();
    reportLinks(send)();
    expect(said).toEqual([['/a']]);
  });

  it('resolves a relative link against the page', () => {
    page('<a href="next">next</a><a href="../up">up</a>');
    const { said, send } = spy();
    reportLinks(send)();
    expect(said[0]).toEqual(['/next', '/up']);
  });

  it('stops at 100 links, however many the page has', () => {
    page(Array.from({ length: 250 }, (_, i) => `<a href="/p${i}">${i}</a>`).join(''));
    const { said, send } = spy();
    reportLinks(send)();
    expect(said[0]).toHaveLength(100);
    expect(said[0][0]).toBe('/p0');
  });

  it('has nothing to say for a page that never had links, but says so when the links go', () => {
    page('<p>none</p>');
    const { said, send } = spy();
    const run = reportLinks(send);
    run();
    expect(said).toEqual([]);
    page('<a href="/a">A</a>');
    run();
    page('<p>none again</p>');
    run();
    expect(said).toEqual([['/a'], []]);
  });
});

describe('reportLinks timing', () => {
  it('looks again after the page has had time to draw its links, and says only what is new', () => {
    page('<a href="/a">A</a>');
    const { said, send } = spy();
    reportLinks(send)();
    expect(said).toEqual([['/a']]);
    page('<a href="/a">A</a><a href="/late">late</a>');
    vi.advanceTimersByTime(1500);
    expect(said).toEqual([['/a'], ['/a', '/late']]);
  });

  it('says nothing the second time when the page did not change', () => {
    page('<a href="/a">A</a>');
    const { said, send } = spy();
    reportLinks(send)();
    vi.advanceTimersByTime(1500);
    expect(said).toEqual([['/a']]);
  });

  it('does not look before the wait is over', () => {
    page('<a href="/a">A</a>');
    const { said, send } = spy();
    reportLinks(send)();
    page('<a href="/b">B</a>');
    vi.advanceTimersByTime(1499);
    expect(said).toEqual([['/a']]);
  });

  it('remembers what it said between runs: the same page reported again is not repeated', () => {
    page('<a href="/a">A</a>');
    const { said, send } = spy();
    const run = reportLinks(send);
    run();
    run();
    expect(said).toEqual([['/a']]);
    page('<a href="/b">B</a>');
    run();
    expect(said).toEqual([['/a'], ['/b']]);
  });
});
