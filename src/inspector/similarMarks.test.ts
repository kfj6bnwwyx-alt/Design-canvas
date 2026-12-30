// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { MAX_MATCHES } from '../shared/similar.ts';
import { describeLikeness, findSimilar, SimilarMarks, shapeOf } from './similarMarks.ts';

const $ = (sel: string) => document.querySelector(sel) as Element;
const all = () => true;
const card = (cls: string, inner = '<h2>A</h2><p>B</p>') => `<article class="${cls}">${inner}</article>`;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('shapeOf', () => {
  it('names the kinds of children two levels down, a run of one kind once, and a drawing as one', () => {
    document.body.innerHTML =
      '<div><h2>A<b><i>x</i></b></h2><ul><li>1</li><li>2</li></ul><svg><path/><g/></svg><script></script></div>';
    expect(shapeOf($('div'))).toBe('h2(b),ul(li),svg');
  });

  it('is the same for a list of two and a list of three', () => {
    document.body.innerHTML = '<ul><li></li><li></li></ul><ol><li></li><li></li><li></li></ol>';
    expect(shapeOf($('ul'))).toBe(shapeOf($('ol')));
  });
});

describe('findSimilar', () => {
  it('finds the cards like the selected one, an open one too, and neither it nor the odd ones', () => {
    document.body.innerHTML = `<main>${card('card')}${card('card is-open')}${card('card')}${card('card', '<img>')}</main>
      <aside>${card('card promo')}</aside><section class="card"><h2></h2><p></p></section>`;
    const cards = [...document.querySelectorAll('article')];
    expect(findSimilar(describeLikeness(cards[0]), new Set([cards[0]]), all)).toEqual({
      els: [cards[1], cards[2]],
      capped: false,
    });
  });

  it('pays no heed to a class a framework toggles', () => {
    document.body.innerHTML = '<a class="nav router-link-active">1</a><p><a class="nav">2</a></p>';
    const el = $('a');
    expect(findSimilar(describeLikeness(el), new Set([el]), all).els).toEqual([$('p a')]);
  });

  it('leaves out what does not show, and says when it stopped looking', () => {
    document.body.innerHTML = card('card').repeat(4);
    const cards = [...document.querySelectorAll('article')];
    const like = describeLikeness(cards[0]);
    expect(findSimilar(like, new Set([cards[0]]), (el) => el !== cards[2]).els).toEqual([cards[1], cards[3]]);
    expect(findSimilar(like, new Set([cards[0]]), all, 2)).toEqual({ els: [cards[1]], capped: true });
  });

  it('stops at the most it outlines, and says so', () => {
    document.body.innerHTML = '<i></i>'.repeat(MAX_MATCHES + 1);
    const like = describeLikeness($('i'));
    expect(findSimilar(like, new Set([$('i')]), all)).toMatchObject({ capped: false, els: { length: MAX_MATCHES } });
    expect(findSimilar(like, new Set([null]), all)).toMatchObject({ capped: true, els: { length: MAX_MATCHES } });
  });

  it('looks in open shadow roots', () => {
    document.body.innerHTML = '<b class="tag"></b><x-card></x-card>';
    const root = $('x-card').attachShadow({ mode: 'open' });
    root.innerHTML = '<b class="tag"></b>';
    expect(findSimilar(describeLikeness($('b')), new Set([$('b')]), all).els).toEqual([root.querySelector('b')]);
  });
});

describe('SimilarMarks', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const start = (arrived = () => true) => {
    document.body.innerHTML = card('card').repeat(3);
    const said: InspectorMessage[] = [];
    const drawn: number[] = [];
    const draw = (rects: DOMRect[]) => {
      drawn.push(rects.length);
      return true;
    };
    const marks = new SimilarMarks(
      (m) => said.push(m),
      draw,
      () => $('article'),
      arrived,
      (like, except) => findSimilar(like, except, all),
    );
    return { marks, said, drawn, ask: { requestId: 's1', likeness: describeLikeness($('article')) } };
  };

  it('outlines and counts at once, then again when the page changes, saying it only when it differs', () => {
    const { marks, said, drawn, ask } = start();
    marks.set(ask);
    expect(said).toEqual([{ type: 'similar-found', requestId: 's1', count: 2, capped: false, settled: true }]);
    expect(drawn.at(-1)).toBe(2);
    marks.pageChanged();
    vi.advanceTimersByTime(1000);
    expect(said).toHaveLength(1);
    document.body.insertAdjacentHTML('beforeend', card('card'));
    marks.pageChanged();
    vi.advanceTimersByTime(1000);
    expect(said.at(-1)).toMatchObject({ count: 3 });
  });

  it('leaves out what was taken out on this page, and not what was taken out on another', () => {
    const { marks, said, ask } = start();
    const page = location.pathname + location.search + location.hash;
    marks.set({ ...ask, except: [{ page, selector: 'article:nth-of-type(2)' }] });
    expect(said.at(-1)).toMatchObject({ count: 1 });
    marks.set({ ...ask, except: [{ page: '/elsewhere', selector: 'article:nth-of-type(2)' }] });
    expect(said.at(-1)).toMatchObject({ count: 2 });
  });

  it('takes a variant that was taken out off the number of variants too', () => {
    const { marks, said, ask } = start();
    document.querySelectorAll('article')[2]?.classList.add('card--wide');
    const page = location.pathname + location.search + location.hash;
    marks.set(ask);
    expect(said.at(-1)).toMatchObject({ count: 2, variants: 1 });
    marks.set({ ...ask, except: [{ page, selector: 'article:nth-of-type(3)' }] });
    expect(said.at(-1)).toMatchObject({ count: 1 });
    expect(said.at(-1)).not.toHaveProperty('variants');
  });

  it('asks for a match to be taken out only for a press on its corner', () => {
    const { marks, said, ask } = start();
    const second = document.querySelectorAll('article')[1];
    second.getBoundingClientRect = () => new DOMRect(0, 100, 200, 50);
    marks.set(ask);
    expect(marks.takeAt(100, 120)).toBe(false);
    expect(marks.takeAt(198, 102)).toBe(true);
    expect(said.at(-1)).toMatchObject({ type: 'similar-taken-out' });
  });

  it('goes on counting a page that is still arriving, and says when it has', () => {
    let there = false;
    const { marks, said, ask } = start(() => there);
    marks.set(ask);
    expect(said.at(-1)).toMatchObject({ settled: false });
    there = true;
    vi.advanceTimersByTime(1000);
    expect(said.at(-1)).toMatchObject({ count: 2, settled: true });
  });

  it('takes a new element for the selected one that left, and none that was beside it', () => {
    const { marks, ask } = start();
    marks.set(ask);
    const [first, second] = document.querySelectorAll('article');
    marks.selectedLost();
    first?.replaceWith(first.cloneNode(true));
    expect(marks.mayReplace(second as Element)).toBe(false);
    expect(marks.mayReplace($('article'))).toBe(true);
  });

  it('takes the outlines off and stops looking when told to', () => {
    const { marks, said, drawn, ask } = start(() => false);
    marks.set(ask);
    marks.set(null);
    expect(drawn.at(-1)).toBe(0);
    expect(marks.active).toBe(false);
    marks.pageChanged();
    vi.advanceTimersByTime(5000);
    expect(said).toHaveLength(1);
  });
});

describe('a variant', () => {
  it('is found with those like it, and counted as one', () => {
    document.body.innerHTML = '<a class="btn btn-primary"></a><a class="btn btn-danger"></a><a class="btn promo"></a>';
    const [first, second] = document.querySelectorAll('a');
    expect(findSimilar(describeLikeness(first as Element), new Set([first as Element]), () => true)).toEqual({
      els: [second],
      variants: 1,
      capped: false,
    });
  });
});

describe('what the board has read', () => {
  it('is what it has now with the selected one among them, in the page’s order, and nothing once it is off', () => {
    document.body.innerHTML = card('card').repeat(3);
    const [a, b, c] = document.querySelectorAll('article');
    const marks = new SimilarMarks(
      () => {},
      () => false,
      () => b,
      () => true,
      () => ({ els: [a, c], capped: false }),
      () => () => {},
    );
    expect(marks.matches()).toEqual([]);
    marks.set({ requestId: '1', likeness: describeLikeness(b) });
    expect(marks.matches()).toEqual([a, b, c]);
    a.remove();
    expect(marks.matches()).toEqual([b, c]);
    marks.set(null);
    expect(marks.matches()).toEqual([]);
  });
});
