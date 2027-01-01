// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPONENTS_ASKED, type ComponentsAsked } from '../shared/componentsAsked.ts';
import type { InstancesAsk } from '../shared/instances.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { READING } from '../shared/viewMessages.ts';
import { InstanceMarks } from './instanceMarks.ts';

const at = (file: string, line: number, column = 1) => `data-canvas-source="${file}:${line}:${column}"`;
/** An element written in the component's file, lines 1 to 9. */
const own = (line: number, inner = '') => `<div ${at('src/Card.tsx', line)}>${inner}</div>`;
/** One written in a page that uses it. */
const used = (inner: string) => `<main ${at('src/Page.tsx', 20)}>${inner}</main>`;
const ask: InstancesAsk = {
  requestId: 'i1',
  file: 'src/Card.tsx',
  from: 1,
  to: 9,
  users: ['src/Page.tsx'],
  outline: false,
};
const all = () => true;
beforeEach(() => {
  document.body.innerHTML = '';
});

describe('InstanceMarks', () => {
  afterEach(() => vi.useRealTimers());

  const marks = (arrived = () => true) => {
    const sent: InspectorMessage[] = [];
    const drawn: number[] = [];
    const picked: Element[] = [];
    const m = new InstanceMarks(
      (msg) => sent.push(msg),
      (rects) => drawn.push(rects.length) > 0,
      (el) => picked.push(el),
      arrived,
      () => () => {},
      all,
    );
    return { m, sent, drawn, picked };
  };

  it('answers with the count, outlines only when asked, and counts again as the page changes', () => {
    vi.useFakeTimers();
    document.body.innerHTML = used(own(2));
    const { m, sent, drawn } = marks();
    m.set(ask);
    expect(sent.at(-1)).toEqual({
      type: 'instances-found',
      requestId: 'i1',
      count: 1,
      capped: false,
      marked: true,
      settled: true,
    });
    expect(drawn.at(-1)).toBe(0);
    m.set({ ...ask, outline: true });
    expect(drawn.at(-1)).toBe(1);
    document.querySelector('main')?.insertAdjacentHTML('beforeend', own(2));
    m.pageChanged();
    vi.advanceTimersByTime(1000);
    expect(sent.at(-1)).toMatchObject({ count: 2 });
  });

  it('takes the outlines off for null, and ignores an ask that is not one', () => {
    document.body.innerHTML = used(own(2));
    const { m, sent, drawn } = marks();
    m.set({ requestId: 'x', file: 3 } as never);
    expect([sent, m.active]).toEqual([[], false]);
    m.set({ ...ask, outline: true });
    m.set(null);
    expect([drawn.at(-1), m.active]).toEqual([0, false]);
  });

  it('selects the first one for the board, whether or not they are being counted', () => {
    document.body.innerHTML = used(own(2) + own(2));
    const { m, picked } = marks();
    m.goTo({ requestId: 'x' } as never);
    expect(picked).toEqual([]);
    m.goTo(ask);
    expect(picked).toEqual([document.querySelectorAll('div')[0]]);
  });

  it('goes to one a page draws only after it has loaded, though the counting has stopped', () => {
    vi.useFakeTimers();
    let there = false;
    const { m, picked } = marks(() => there);
    m.set(ask);
    m.goTo(ask);
    m.set(null);
    vi.advanceTimersByTime(400);
    expect(picked).toEqual([]);
    document.body.innerHTML = used(own(2));
    vi.advanceTimersByTime(400);
    expect(picked).toHaveLength(1);
    // Nor for ever: a page that has arrived without one has none.
    document.body.innerHTML = '';
    m.goTo(ask);
    there = true;
    vi.advanceTimersByTime(400);
    document.body.innerHTML = used(own(2));
    vi.advanceTimersByTime(5000);
    expect(picked).toHaveLength(1);
  });
});

describe('the inspector that only reads', () => {
  it('takes none of these', () => {
    expect([...READING].filter((type) => type.includes('instance'))).toEqual([]);
  });

  it('puts one outline round all that one drew side by side, and goes to the first of it, where the page tells', () => {
    document.body.innerHTML = '<dl><dt></dt><dd></dd></dl><p></p>';
    const [dt, dd, p] = ['dt', 'dd', 'p'].map((tag) => document.querySelector(tag) as Element);
    dt.getBoundingClientRect = () => new DOMRect(10, 10, 20, 20);
    dd.getBoundingClientRect = () => new DOMRect(40, 15, 30, 25);
    p.getBoundingClientRect = () => new DOMRect(500, 500, 10, 10);
    const listen = (e: Event) => (e as CustomEvent<ComponentsAsked>).detail.answer({ instances: [[dt, dd, p]] });
    document.addEventListener(COMPONENTS_ASKED, listen);
    const rects: DOMRect[][] = [];
    const sent: InspectorMessage[] = [];
    const picked: Element[] = [];
    const m = new InstanceMarks(
      (msg) => sent.push(msg),
      (all) => rects.push(all) > 0,
      (el) => picked.push(el),
      () => true,
      () => () => {},
      all,
    );
    m.set({ ...ask, name: 'Pair', outline: true });
    expect(sent).toMatchObject([{ count: 1, told: true, marked: true }]);
    expect(rects.at(-1)?.map(({ x, y, width, height }) => [x, y, width, height])).toEqual([[10, 10, 60, 30]]);
    m.goTo({ ...ask, name: 'Pair' });
    expect(picked).toEqual([dt]);
    document.removeEventListener(COMPONENTS_ASKED, listen);
  });
});
