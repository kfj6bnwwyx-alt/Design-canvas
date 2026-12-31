// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstancesAsk } from '../shared/instances.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { MAX_MATCHES } from '../shared/similar.ts';
import { READING } from '../shared/viewMessages.ts';
import { findInstances, InstanceMarks } from './instances.ts';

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
const count = (html: string) => {
  document.body.innerHTML = html;
  const { els, unsure, capped, marked } = findInstances(ask, all);
  return { n: els.length, unsure, capped, marked };
};

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('findInstances', () => {
  it('counts a button one, and three side by side three', () => {
    expect(count(used(own(2))).n).toBe(1);
    expect(count(used(own(2).repeat(3))).n).toBe(3);
  });

  it('does not count what a component is made of', () => {
    expect(count(used(own(2, own(3) + own(4, own(5))))).n).toBe(1);
  });

  it('counts a Card in a Card two, wrapped in the component’s own elements or not', () => {
    expect(count(used(own(2, own(2)))).n).toBe(2);
    expect(count(used(own(2, own(3, own(2))))).n).toBe(2);
  });

  it('counts a Card whose root is another component one, though its heading and text are its own', () => {
    const panel = `<section ${at('src/Panel.tsx', 3)}>${own(3)}${own(4)}</section>`;
    expect(count(used(panel))).toMatchObject({ n: 1, unsure: true });
  });

  it('is not certain of one whose parts sit in two places of another component', () => {
    const panel = `<div ${at('src/Panel.tsx', 2)}><header ${at('src/Panel.tsx', 3)}>${own(3)}</header><footer ${at('src/Panel.tsx', 5)}>${own(5)}</footer></div>`;
    expect(count(used(panel))).toMatchObject({ unsure: true });
    // The same place in two of them is two instances.
    const twice = `<div ${at('src/Panel.tsx', 2)}>${own(3)}</div>`.repeat(2);
    expect(count(used(twice))).toMatchObject({ n: 2, unsure: false });
  });

  it('counts two roots side by side one, and two of the pair two, not saying it is certain', () => {
    expect(count(used(own(2) + own(3)))).toMatchObject({ n: 1, unsure: true });
    expect(count(used(own(2) + own(3) + own(2) + own(3))).n).toBe(2);
  });

  it('takes the component’s file outside its lines as a place that uses it', () => {
    expect(count(`<div ${at('src/Card.tsx', 40)}>${own(2)}</div>`).n).toBe(1);
  });

  it('counts none where there is none, and says when the page has no source marks', () => {
    expect(count(used(''))).toEqual({ n: 0, unsure: false, capped: false, marked: true });
    expect(count('<main><div></div></main>')).toEqual({ n: 0, unsure: false, capped: false, marked: false });
  });

  it('looks in open shadow roots, going up through their hosts', () => {
    document.body.innerHTML = used('<x-host></x-host>');
    const root = (document.querySelector('x-host') as Element).attachShadow({ mode: 'open' });
    root.innerHTML = own(2, own(3));
    expect(findInstances(ask, all).els).toEqual([root.querySelector('div')]);
  });

  it('stops at the most it shows, and leaves out what does not show', () => {
    expect(count(used(own(2).repeat(MAX_MATCHES + 3)))).toMatchObject({ n: MAX_MATCHES, capped: true });
    expect(findInstances(ask, () => false).els).toEqual([]);
  });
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
});
