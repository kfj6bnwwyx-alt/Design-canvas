// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { canvasData, inlineImages, rememberedImages, viewOrder } from './pageImages.ts';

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

describe('canvasData', () => {
  const fakeCanvas = (width: number, height: number, data: string) =>
    ({ width, height, toDataURL: vi.fn(() => data) }) as unknown as HTMLCanvasElement & { toDataURL: Mock };

  it('leaves out a canvas that reads back blank, as WebGL does unless it keeps its drawing', () => {
    const canvas = fakeCanvas(64, 64, 'data:image/png;base64,AAAA');
    expect(canvasData(canvas, 1000, { blank: () => true, tooBig: new WeakMap() })).toBeNull();
    expect(canvas.toDataURL).not.toHaveBeenCalled();
  });

  it('writes a canvas too big to keep out only once while its size stays the same', () => {
    const canvas = fakeCanvas(2000, 2000, `data:image/png;base64,${'A'.repeat(5000)}`);
    const o = { blank: () => false, tooBig: new WeakMap<HTMLCanvasElement, string>() };
    expect(canvasData(canvas, 1000, o)).toBeNull();
    expect(canvasData(canvas, 1000, o)).toBeNull();
    expect(canvas.toDataURL).toHaveBeenCalledTimes(1);
    canvas.width = 100;
    canvasData(canvas, 1000, o);
    expect(canvas.toDataURL).toHaveBeenCalledTimes(2);
  });
});

describe('rememberedImages', () => {
  it('fetches each address once, whether it came back or not', async () => {
    const read = vi.fn(async (url: string) => (url.endsWith('ok.png') ? 'data:image/png;base64,AA' : null));
    const remembered = rememberedImages(read);
    for (let i = 0; i < 3; i++) {
      expect(await remembered('http://app/ok.png', 100)).toBe('data:image/png;base64,AA');
      expect(await remembered('http://app/cors.png', 100)).toBeNull();
    }
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('honours a smaller limit than the one it was read with', async () => {
    const remembered = rememberedImages(async () => `data:image/png;base64,${'A'.repeat(50)}`);
    expect(await remembered('http://app/a.png', 100)).not.toBeNull();
    expect(await remembered('http://app/a.png', 10)).toBeNull();
  });
});
