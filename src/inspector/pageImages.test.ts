// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { inlineImages, viewOrder } from './pageImages.ts';

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = Number(this.getAttribute('data-top') ?? 0);
    return { x: 0, y: top, width: 10, height: 10, top, left: 0, right: 10, bottom: top + 10, toJSON: () => ({}) };
  });
});

function loaded(src: string, top: number): HTMLImageElement {
  const img = document.createElement('img');
  img.setAttribute('data-top', String(top));
  Object.defineProperties(img, {
    complete: { value: true },
    naturalWidth: { value: 10 },
    currentSrc: { value: src },
  });
  document.body.append(img);
  return img;
}

it('puts what is in view first, then the rest in document order', () => {
  document.body.innerHTML = '';
  const below = loaded('http://app/below.png', 5000);
  const inView = loaded('http://app/in.png', 100);
  const further = loaded('http://app/further.png', 9000);
  expect(viewOrder([below, inView, further], 800)).toEqual([inView, below, further]);
});

it('inlines what fits within each limit and the total, leaving the rest as links', async () => {
  document.body.innerHTML = '';
  const a = loaded('http://app/a.png', 0);
  const big = loaded('http://app/big.png', 10);
  const b = loaded('http://app/b.png', 20);
  const c = loaded('http://app/c.png', 30);
  const sizes: Record<string, number> = { a: 40, big: 500, b: 40, c: 40 };
  const read = vi.fn(async (url: string, max: number) => {
    const name = url.split('/').pop()?.split('.')[0] ?? '';
    const data = `data:image/png;base64,${'A'.repeat(sizes[name])}`;
    return data.length <= max ? data : null;
  });
  const images = await inlineImages(document, read, { total: 150, each: 100 });
  expect([...images.keys()]).toEqual([a, b]);
  expect(images.has(big)).toBe(false);
  expect(images.has(c)).toBe(false); // the total ran out
});

it('passes over images that never loaded, or that are data already', async () => {
  document.body.innerHTML = '<img src="http://app/broken.png">';
  loaded('data:image/png;base64,AAAA', 0);
  const read = vi.fn(async () => 'data:image/png;base64,AA');
  expect((await inlineImages(document, read)).size).toBe(0);
  expect(read).not.toHaveBeenCalled();
});
