// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';

// The map's real limit is 2,000, which takes a while to fill in a fake DOM: a small one shows the same choice.
vi.mock('../shared/elementMap.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../shared/elementMap.ts')>()),
  MAX_ELEMENTS: 5,
}));

import { collect } from './capture.ts';

// happy-dom lays nothing out, so each element's box is written on it: `data-box="x y width height"`.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [x, y, width, height] = (this.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
    return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON: () => ({}) };
  });
  document.body.setAttribute('data-box', '0 0 400 1000');
});

it('past the limit, drops the smallest elements, so the bottom of a busy page is kept', () => {
  const specks = Array.from({ length: 10 }, (_, i) => `<i data-box="${i} 5 1 1">x</i>`).join('');
  document.body.innerHTML = `<main data-box="0 0 400 900">${specks}<section data-box="0 800 400 100">Footer</section></main>`;
  const tags = collect(400, 1000).map((e) => e.tag);
  expect(tags).toHaveLength(5);
  // The page's own boxes are kept, and the specks are what's left out, though the footer comes after all of them.
  expect(tags).toEqual(expect.arrayContaining(['body', 'main', 'section']));
  expect(tags.filter((t) => t === 'i')).toHaveLength(2);
});

it('keeps the ids in document order, running on from the first', () => {
  document.body.innerHTML = `<main data-box="0 0 400 900">${'<i data-box="0 0 1 1">x</i>'.repeat(10)}<p data-box="0 800 400 50">End</p></main>`;
  const ids = collect(400, 1000).map((e) => e.id);
  expect(ids).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
});
