// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseElementMap } from '../shared/elementMap.ts';
import { collect } from './capture.ts';

// happy-dom lays nothing out, so each element's box is written on it: `data-box="x y width height"`.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [x, y, width, height] = (this.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
    return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON: () => ({}) };
  });
  document.head.innerHTML = '<title>T</title><style>.gone{display:none}</style>';
  document.body.setAttribute('data-box', '0 0 400 2000');
  document.body.innerHTML = `
    <main class="page" data-box="0 0 400 900">
      <button class="cta" data-box="20 30 120 44">Buy <b data-box="30 40 20 10">now</b></button>
      <div class="gone" data-box="0 0 100 100">hidden</div>
      <span data-box="0 0 0 0">empty</span>
      <svg data-box="200 30 24 24"><path d="M0 0" data-box="200 30 24 24"></path></svg>
      <script data-box="0 0 10 10">1</script>
    </main>
    <footer data-box="0 1500 400 100">below the picture</footer>`;
});
afterEach(() => vi.restoreAllMocks());

it('reports what’s on the picture as the inspector would, in document order', () => {
  const elements = collect(400, 1000).elements;
  expect(elements.map((e) => e.tag)).toEqual(['body', 'main', 'button', 'b', 'svg', 'path']);
  const button = elements[2];
  expect(button).toMatchObject({
    id: 'e3',
    selector: 'body > main.page > button.cta',
    classes: 'cta',
    rect: { x: 20, y: 30, width: 120, height: 44 },
    ancestors: ['body', 'main.page'],
    overridden: [],
    similar: 1,
  });
  expect(new Set(elements.map((e) => e.id)).size).toBe(elements.length);
  expect(parseElementMap({ version: 1, elements })).toEqual(elements);
});

it('gives boxes from the page’s top, however far it scrolled', () => {
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(100);
  const button = collect(400, 1000).elements.find((e) => e.tag === 'button');
  expect(button?.rect.y).toBe(130);
});

it('changes nothing on the page', () => {
  const before = document.documentElement.outerHTML;
  collect(400, 1000);
  expect(document.documentElement.outerHTML).toBe(before);
});

it('records the shapes inside an svg after it, at least 4 px each way, a g only with a fill of its own, and not the insides of math', () => {
  document.body.innerHTML = `<main data-box="0 0 400 900">
    <svg data-box="0 0 100 100">
      <path d="M0 0" data-box="0 0 50 50" fill="red"></path>
      <path d="M0 0" data-box="60 0 3 50"></path>
      <g data-box="0 60 40 40"><circle data-box="0 60 20 20"></circle></g>
      <g fill="blue" data-box="50 60 40 40"></g>
    </svg>
    <math data-box="0 200 40 20"><mi data-box="0 200 20 20">x</mi></math>
  </main>`;
  const elements = collect(400, 1000).elements;
  expect(elements.map((e) => e.tag)).toEqual(['body', 'main', 'svg', 'path', 'circle', 'g', 'math']);
  const path = elements.find((e) => e.tag === 'path');
  expect(path?.paint).toBeDefined();
  expect(elements.find((e) => e.tag === 'svg')?.paint).toBeUndefined();
  expect(parseElementMap({ version: 1, elements })).toEqual(elements);
});

it('says nothing of where an element is written in the project, which is not for who reads a published board', () => {
  document.querySelector('main')?.setAttribute('data-canvas-source', 'src/App.tsx:3:5');
  document.querySelector('button')?.setAttribute('data-canvas-source', 'src/Buy.tsx:7:5');
  const { elements } = collect(400, 1000);
  expect(elements.map((e) => e.tag)).toContain('button');
  expect(JSON.stringify(elements)).not.toMatch(/App\.tsx|Buy\.tsx|canvas-source|sourceWithin|fromSource/);
});
