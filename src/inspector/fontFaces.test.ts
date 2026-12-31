import { expect, it } from 'vitest';
import {
  chooseFaces,
  faceId,
  faceSources,
  faceText,
  normalFace,
  sniffFont,
  sourceOrder,
  unusedFaces,
  withinBudget,
} from './fontFaces.ts';

it('tells a rule and a loaded face apart by what they are, not how they were written', () => {
  const rule = { family: '"Inter"', weight: 'normal', style: '', range: 'U+0000-00FF, U+0131' };
  const loaded = { family: 'inter', weight: '400', style: 'normal', range: 'u+0000-00ff,u+0131' };
  expect(faceId(rule)).toBe(faceId(loaded));
  expect(faceId({ ...rule, weight: '700' })).not.toBe(faceId(loaded));
  expect(faceId({ ...rule, range: '' })).toBe(faceId({ ...rule, range: 'U+0-10FFFF' }));
  expect(normalFace({ family: 'A', weight: '100 900', style: 'italic', range: '' }).weight).toBe('100 900');
  expect(normalFace({ family: 'A', weight: '400 400', style: '', range: '' }).weight).toBe('400');
});

it('reads the files a src offers, whole, with their formats, leaving local() out', () => {
  const src = 'local("Inter"), url(/f/a.woff2) format("woff2"), url("b.woff?v=1,2") format(\'woff\'), url(c.ttf)';
  expect(faceSources(src, 'https://cdn.example/css/site.css')).toEqual([
    { url: 'https://cdn.example/f/a.woff2', format: 'woff2' },
    { url: 'https://cdn.example/css/b.woff?v=1,2', format: 'woff' },
    { url: 'https://cdn.example/css/c.ttf', format: 'truetype' },
  ]);
});

it('tries woff2 first, then woff, then the rest, keeping the page order among equals', () => {
  const order = sourceOrder([
    { url: 'a.eot', format: 'embedded-opentype' },
    { url: 'b.ttf', format: 'truetype' },
    { url: 'c.woff', format: 'woff' },
    { url: 'd.woff2', format: 'woff2' },
  ]).map((s) => s.url);
  expect(order).toEqual(['d.woff2', 'c.woff', 'b.ttf', 'a.eot']);
});

it('knows a font file by its first bytes and refuses a page', () => {
  expect(sniffFont(new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0]))?.mime).toBe('font/woff2');
  expect(sniffFont(new Uint8Array([0x77, 0x4f, 0x46, 0x46]))?.format).toBe('woff');
  expect(sniffFont(new Uint8Array([0, 1, 0, 0, 9]))?.format).toBe('truetype');
  expect(sniffFont(new TextEncoder().encode('<!doctype html>'))).toBeNull();
});

it('takes the smallest faces that fit and counts a shared file once', () => {
  const taken = [
    { id: 'big', url: 'big', size: 500 },
    { id: 'a', url: 'var', size: 300 },
    { id: 'b', url: 'var', size: 300 },
    { id: 'small', url: 'small', size: 100 },
  ];
  expect([...withinBudget(taken, 700)].sort()).toEqual(['a', 'b', 'small']);
  expect([...withinBudget(taken, 99)]).toEqual([]);
  expect([...withinBudget(taken, 1000)].sort()).toEqual(['a', 'b', 'big', 'small']);
});

it('writes a face with its file as data and nothing else asked for', () => {
  const given: Record<string, string> = { 'font-family': '"Inter"', 'font-weight': '400', 'unicode-range': 'U+0-FF' };
  expect(faceText((d) => given[d] ?? '', 'data:font/woff2;base64,AA', 'woff2')).toBe(
    '@font-face{font-family:"Inter";font-weight:400;unicode-range:U+0-FF;src:url("data:font/woff2;base64,AA") format("woff2")}',
  );
});

it('keeps the last rule of each face in use and leaves out the rest', () => {
  const faces = [
    { key: 'a1', id: 'a' },
    { key: 'a2', id: 'a' },
    { key: 'b1', id: 'b' },
    { key: 'c1', id: 'c' },
  ];
  const { winners, leftOut } = chooseFaces(faces, new Set(['a', 'c']));
  expect(winners.map((w) => w.key)).toEqual(['a2', 'c1']);
  expect([...leftOut].sort()).toEqual(['a1', 'b1']);
  expect(
    chooseFaces(
      [
        { key: 'x', id: 'a' },
        { key: 'x', id: 'a' },
      ],
      new Set(['a']),
    ).leftOut.size,
  ).toBe(0);
});

it('takes for unused the faces that nothing on the page has loaded, the last rule of each', () => {
  const at = (family: string, weight: string, key: string) => ({
    key,
    id: faceId({ family, weight, style: 'normal', range: '' }),
  });
  const faces = [at('Inter', '400', 'a'), at('Inter', '700', 'b'), at('Inter', '700', 'c'), at('Lora', '400', 'd')];
  const loaded = new Set([faces[0].id]);
  expect(unusedFaces(faces, loaded).map(({ key }) => key)).toEqual(['c', 'd']);
  // A rule another of the same face overrides stands for nothing.
  expect(unusedFaces([at('Inter', '400', 'x'), faces[0]], loaded)).toEqual([]);
});
