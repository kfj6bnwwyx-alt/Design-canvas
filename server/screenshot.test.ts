// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { restScripts } from './pageRest.ts';
import { BROWSER, collectScript, findRects, reachScript, TO_TOP } from './screenshot.ts';

// Playwright turns Chrome's sandbox off unless told otherwise.
it('keeps Chrome in its sandbox', () => {
  expect(BROWSER.chromiumSandbox).toBe(true);
});

it('finds elements by selector, through shadow roots, and gives null for none or a bad selector', () => {
  document.body.innerHTML = '<main><h1 class="title">Hi</h1><x-card></x-card></main>';
  const card = document.querySelector('x-card');
  card?.attachShadow({ mode: 'open' }).append(Object.assign(document.createElement('p'), { className: 'inner' }));
  const [title, inner, missing, bad] = findRects(['main > h1.title', 'x-card >>> p.inner', '.nope', '[[']);
  expect(title).toEqual(expect.objectContaining({ x: expect.any(Number), width: expect.any(Number) }));
  expect(inner).not.toBeNull();
  expect(missing).toBeNull();
  expect(bad).toBeNull();
});

/** Run as the capture browser runs it: by `eval`, from no scope but the global one. */
// biome-ignore lint/security/noGlobalEval: what the capture browser does with it
const globalEval = eval;

it('runs the capture bundle and asks it for the picture’s elements, as text tsx has nothing to wrap', () => {
  const script = collectScript('var __canvasCapture = { collect: (w, h) => [w, h] };', { width: 390, height: 1600 });
  expect(globalEval(`"use strict";${script}`)).toEqual([390, 1600]);
  expect(globalThis).not.toHaveProperty('__canvasCapture');
});

it('makes a short page reach the bottom of its picture', () => {
  document.documentElement.removeAttribute('style');
  globalEval(reachScript({ width: 390, height: 1600 }));
  expect(document.documentElement.style.getPropertyValue('min-height')).toBe('1600px');
});

it('measures from the top of the page, as the picture is taken, however far the page has scrolled', () => {
  document.body.innerHTML = '<h1>Hi</h1>';
  const h1 = document.querySelector('h1') as HTMLElement;
  h1.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: -280, width: 50, height: 20 });
  window.scrollTo(30, 300);
  expect(findRects(['h1'])).toEqual([{ x: 40, y: 20, width: 50, height: 20 }]);
  window.scrollTo(0, 0);
});

it('scrolls to the top before measuring and taking the picture, without a smooth scroll', async () => {
  window.scrollTo(0, 400);
  await globalEval(TO_TOP);
  expect([window.scrollX, window.scrollY]).toEqual([0, 0]);
});

it('looks at the page for what is still arriving: animations that end, not endless ones, and images in the picture', () => {
  const animation = (playState: string, endTime: number) => ({
    playState,
    pending: false,
    effect: { getComputedTiming: () => ({ endTime }) },
  });
  document.body.innerHTML = '<img id="in" alt=""><img id="below" alt="">';
  const place = (id: string, top: number) => {
    const img = document.getElementById(id) as HTMLElement;
    Object.defineProperty(img, 'complete', { value: false });
    img.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: top, width: 50, height: 50 });
  };
  place('in', 100);
  place('below', 5000);
  Object.assign(document, {
    images: document.querySelectorAll('img'),
    getAnimations: () => [
      animation('running', 1200),
      animation('running', Number.POSITIVE_INFINITY),
      animation('finished', 1200),
    ],
  });
  const sample = globalEval(restScripts.sample(800)) as Record<string, unknown>;
  expect(sample).toMatchObject({ running: 1, imagesPending: 1, fontsLoading: false });
});
