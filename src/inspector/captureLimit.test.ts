// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';

// The map's real limits take a while to fill in a fake DOM: small ones show the same choice.
const limit = vi.hoisted(() => ({ bytes: 2_000_000 }));
vi.mock('../shared/elementMap.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../shared/elementMap.ts')>()),
  MAX_ELEMENTS: 5,
  get MAX_ELEMENT_BYTES() {
    return limit.bytes;
  },
}));

import { collect } from './capture.ts';

// happy-dom lays nothing out, so each element's box is written on it: `data-box="x y width height"`.
beforeEach(() => {
  limit.bytes = 2_000_000;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [x, y, width, height] = (this.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
    return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON: () => ({}) };
  });
  document.body.setAttribute('data-box', '0 0 400 1000');
});

it('past the limit, drops the smallest elements, so the bottom of a busy page is kept', () => {
  const specks = Array.from({ length: 10 }, (_, i) => `<i data-box="${i} 5 1 1">x</i>`).join('');
  document.body.innerHTML = `<main data-box="0 0 400 900">${specks}<section data-box="0 800 400 100">Footer</section></main>`;
  const tags = collect(400, 1000).elements.map((e) => e.tag);
  expect(tags).toHaveLength(5);
  // The page's own boxes are kept, and the specks are what's left out, though the footer comes after all of them.
  expect(tags).toEqual(expect.arrayContaining(['body', 'main', 'section']));
  expect(tags.filter((t) => t === 'i')).toHaveLength(2);
});

it('keeps the ids in document order, running on from the first', () => {
  document.body.innerHTML = `<main data-box="0 0 400 900">${'<i data-box="0 0 1 1">x</i>'.repeat(10)}<p data-box="0 800 400 50">End</p></main>`;
  const ids = collect(400, 1000).elements.map((e) => e.id);
  expect(ids).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
});

it('puts an svg’s shapes in only after every ordinary element, the largest first, in document order', () => {
  const shapes = ['10', '30', '20', '40'].map((w, i) => `<path data-box="${i * 50} 5 ${w} ${w}"></path>`).join('');
  document.body.innerHTML = `<main data-box="0 0 400 900"><svg data-box="0 0 300 60">${shapes}</svg><p data-box="0 800 400 50">End</p></main>`;
  // body, main, svg and p are ordinary: four of the five places. One is left, for the biggest shape (40 wide).
  const found = collect(400, 1000).elements;
  expect(found.map((e) => e.tag)).toEqual(['body', 'main', 'svg', 'path', 'p']);
  expect(found[3].rect.width).toBe(40);
});

it('says how many were left out', () => {
  document.body.innerHTML = `<main data-box="0 0 400 900">${'<i data-box="0 0 1 1">x</i>'.repeat(10)}</main>`;
  // body, main and ten `i`s are twelve; five are kept.
  expect(collect(400, 1000).omitted).toBe(7);
});

it('past the byte limit too, keeps the elements with the most of themselves on the picture, not the first', () => {
  // Each long list of classes is its own element's weight: only a few fit a small byte limit.
  const specks = Array.from({ length: 3 }, (_, i) => `<i data-box="${i} 5 1 1" class="${'c'.repeat(500)}">x</i>`).join(
    '',
  );
  document.body.innerHTML = `<main data-box="0 0 400 900">${specks}<section data-box="0 800 400 100">Footer</section></main>`;
  limit.bytes = 3000;
  const { elements, omitted } = collect(400, 1000);
  expect(elements.map((e) => e.tag)).toContain('section');
  expect(omitted).toBeGreaterThan(0);
});
