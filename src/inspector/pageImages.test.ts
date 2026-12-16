// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { ImageMemory } from './imageMemory.ts';
import {
  canvasData,
  emptyCanvasData,
  inlineImages,
  rememberedImages,
  rememberedShrinks,
  viewOrder,
} from './pageImages.ts';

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

const dataOf = (n: number) => `data:image/png;base64,${'A'.repeat(n - 22)}`;

function readSizes(sizes: Record<string, number>) {
  return vi.fn(async (url: string, max: number) => {
    const name = url.split('/').pop()?.split('.')[0] ?? '';
    return name in sizes && sizes[name] <= max ? dataOf(sizes[name]) : null;
  });
}

it('carries what fits as it is and draws a smaller copy of what does not', async () => {
  document.body.innerHTML = '';
  const a = loaded('http://app/a.png', 0);
  const big = loaded('http://app/big.png', 10);
  const b = loaded('http://app/b.png', 20);
  const shrink = vi.fn(async (_el: unknown, max: number) => dataOf(max - 5));
  const images = await inlineImages(document, readSizes({ a: 40, b: 40 }), { total: 300, each: 100 }, { shrink });
  expect(images.get(a)).toBe(dataOf(40));
  expect(images.get(b)).toBe(dataOf(40));
  expect(images.get(big)).toBe(dataOf(95)); // within its allowance of 100, the most one may take
  expect(shrink).toHaveBeenCalledTimes(1);
});

it('gives every picture a share, so none takes the room of the rest', async () => {
  document.body.innerHTML = '';
  const els = Array.from({ length: 22 }, (_, i) => loaded(`http://app/p${i}.png`, i * 10));
  const shrink = vi.fn(async (_el: unknown, max: number) => dataOf(max));
  const images = await inlineImages(document, readSizes({}), { total: 220_000, each: 100_000 }, { shrink });
  expect(images.size).toBe(22);
  for (const el of els) expect(images.get(el)?.length).toBeLessThanOrEqual(10_000);
  expect([...images.values()].reduce((n, d) => n + d.length, 0)).toBeLessThanOrEqual(220_000);
});

it('leaves a picture a link where no smaller copy can be made', async () => {
  document.body.innerHTML = '';
  const tainted = loaded('http://elsewhere/t.png', 0);
  const shrink = vi.fn(async () => null);
  const images = await inlineImages(document, readSizes({}), { total: 1000, each: 500 }, { shrink });
  expect(images.has(tainted)).toBe(false);
});

it('draws nothing more once the page is in use', async () => {
  document.body.innerHTML = '';
  loaded('http://app/a.png', 0);
  loaded('http://app/b.png', 10);
  let calls = 0;
  const shrink = vi.fn(async (_el: unknown, max: number) => {
    calls++;
    return dataOf(max);
  });
  const may = () => calls < 1;
  const images = await inlineImages(document, readSizes({}), { total: 20_000, each: 10_000 }, { shrink, may });
  expect(shrink).toHaveBeenCalledTimes(1);
  expect(images.size).toBe(1);
});

describe('rememberedShrinks', () => {
  it('makes a copy once for an address and shown size, and again for another size', async () => {
    document.body.innerHTML = '';
    const img = loaded('http://app/a.png', 0);
    const raw = vi.fn(async () => dataOf(50));
    const shrink = rememberedShrinks(raw, new ImageMemory());
    await shrink(img, 100, () => true);
    await shrink(img, 100, () => true);
    expect(raw).toHaveBeenCalledTimes(1);
    vi.spyOn(img, 'getBoundingClientRect').mockReturnValue({ width: 99, height: 10 } as DOMRect);
    await shrink(img, 100, () => true);
    expect(raw).toHaveBeenCalledTimes(2);
  });

  it('remembers nothing made after the page came into use', async () => {
    document.body.innerHTML = '';
    const img = loaded('http://app/a.png', 0);
    const raw = vi.fn(async () => dataOf(50));
    const shrink = rememberedShrinks(raw, new ImageMemory());
    await shrink(img, 100, () => false);
    await shrink(img, 100, () => true);
    expect(raw).toHaveBeenCalledTimes(2);
  });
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
  const EMPTY = 'data:image/png;base64,EMPTY';

  it('leaves out a canvas that reads back exactly as an empty one of its size, as WebGL does unless it keeps its drawing', () => {
    const canvas = fakeCanvas(64, 64, EMPTY);
    const empty = vi.fn(() => EMPTY);
    expect(canvasData(canvas, 1000, { empty, tooBig: new WeakMap() })).toBeNull();
    expect(empty).toHaveBeenCalledWith(64, 64);
  });

  it('keeps anything drawn at all, however little of it there is', () => {
    const canvas = fakeCanvas(800, 400, 'data:image/png;base64,ONELINE');
    expect(canvasData(canvas, 1000, { empty: () => EMPTY, tooBig: new WeakMap() })).toBe(
      'data:image/png;base64,ONELINE',
    );
  });

  it('writes a canvas too big to keep out only once while its size stays the same', () => {
    const canvas = fakeCanvas(2000, 2000, `data:image/png;base64,${'A'.repeat(5000)}`);
    const o = { empty: () => EMPTY, tooBig: new WeakMap<HTMLCanvasElement, string>() };
    expect(canvasData(canvas, 1000, o)).toBeNull();
    expect(canvasData(canvas, 1000, o)).toBeNull();
    expect(canvas.toDataURL).toHaveBeenCalledTimes(1);
    canvas.width = 100;
    canvasData(canvas, 1000, o);
    expect(canvas.toDataURL).toHaveBeenCalledTimes(2);
  });
});

describe('emptyCanvasData', () => {
  it('encodes an empty canvas once for each size', () => {
    const encode = vi.fn((w: number, h: number) => `empty ${w}x${h}`);
    const empty = emptyCanvasData(encode);
    expect(empty(10, 20)).toBe('empty 10x20');
    expect(empty(10, 20)).toBe('empty 10x20');
    expect(empty(30, 20)).toBe('empty 30x20');
    expect(encode).toHaveBeenCalledTimes(2);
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
