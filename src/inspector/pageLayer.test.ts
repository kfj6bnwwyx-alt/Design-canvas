// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { type Box, coversWindow, type LayerEnv, layerOpen, layerShown } from './pageLayer.ts';

const win = { width: 1280, height: 234 };
const backdrop: Box = {
  position: 'fixed',
  visibility: 'visible',
  pointerEvents: 'auto',
  zIndex: '10',
  left: 0,
  top: 0,
  width: 1280,
  height: 234,
};

describe('coversWindow', () => {
  it('takes a fixed box that fills the window for a layer, whatever the window is', () => {
    expect(coversWindow(backdrop, win)).toBe(true);
    expect(coversWindow({ ...backdrop, height: 800 }, { width: 1280, height: 800 })).toBe(true);
  });

  it.each([
    ['one that is not fixed', { position: 'absolute' }],
    ['a bar across the top', { height: 56 }],
    ['a sidebar', { width: 240 }],
    ['one hidden', { visibility: 'hidden' }],
    ['one the pointer goes through', { pointerEvents: 'none' }],
    ['a decoration behind the page', { zIndex: '-1' }],
    ['one off to the side', { left: 600 }],
  ])('leaves out %s', (_, change) => {
    expect(coversWindow({ ...backdrop, ...change }, win)).toBe(false);
  });
});

/** A page of these elements, each laid out where it's said to be; `top` is what the pointer would hit at a point. */
function page(html: string, rects: Record<string, [number, number, number, number]>, query: LayerEnv['query']) {
  document.body.innerHTML = html;
  for (const [id, [left, top, width, height]] of Object.entries(rects)) {
    const el = document.getElementById(id) as HTMLElement;
    el.getBoundingClientRect = () =>
      ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
  }
  const env = (hit: (id: string) => string): LayerEnv => ({
    win,
    query,
    hit: () => [document.getElementById(hit('')) ?? document.body],
  });
  return env;
}

const modals =
  (id: string): LayerEnv['query'] =>
  (selector) =>
    selector === '[aria-modal="true"]' ? [document.getElementById(id) as Element] : [];
const FULL: [number, number, number, number] = [100, 20, 600, 200];

describe('layerOpen', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('finds a modal that is showing and is what the pointer hits', () => {
    const env = page('<div id="m" aria-modal="true"><p id="p"></p></div>', { m: FULL }, modals('m'));
    expect(layerOpen(env(() => 'p'))).toBe(true);
  });

  it('is false for a page with nothing open', () => {
    document.body.innerHTML = '<main><p>hi</p></main>';
    expect(layerOpen({ win, query: () => [], hit: () => [document.body] })).toBe(false);
  });

  describe('a closed dialog left in the page', () => {
    it('is not one that is off the window, such as a drawer slid out of sight', () => {
      const env = page('<div id="m" aria-modal="true"></div>', { m: [-320, 0, 320, 234] }, modals('m'));
      expect(layerOpen(env(() => 'm'))).toBe(false);
    });

    it('is not one that is clear', () => {
      const env = page('<div id="m" aria-modal="true" style="opacity:0"></div>', { m: FULL }, modals('m'));
      expect(layerOpen(env(() => 'm'))).toBe(false);
    });

    it('is not one in a clear or hidden wrapper', () => {
      const clear = page('<div style="opacity:0"><div id="m" aria-modal="true"></div></div>', { m: FULL }, modals('m'));
      expect(layerOpen(clear(() => 'm'))).toBe(false);
      const inert = page('<div inert><div id="m" aria-modal="true"></div></div>', { m: FULL }, modals('m'));
      expect(layerOpen(inert(() => 'm'))).toBe(false);
    });

    it('is not one in an aria-hidden wrapper with no size', () => {
      const env = page(
        '<div aria-hidden="true" style="width:0;height:0"><div id="m" aria-modal="true"></div></div>',
        { m: [0, 0, 0, 0] },
        modals('m'),
      );
      expect(layerOpen(env(() => 'm'))).toBe(false);
    });

    it('is not one the pointer goes through to the page', () => {
      const env = page(
        '<div id="m" aria-modal="true" style="pointer-events:none"></div><p id="under"></p>',
        { m: FULL },
        modals('m'),
      );
      expect(layerOpen(env(() => 'under'))).toBe(false);
    });
  });

  it('does not take a full-window fixed background behind the page’s content for a layer', () => {
    document.body.innerHTML = '<div id="bg"></div><div id="content"><p id="hero"></p></div>';
    const bg = document.getElementById('bg') as HTMLElement;
    bg.style.position = 'fixed';
    bg.style.zIndex = '0';
    bg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1280, height: 234, right: 1280, bottom: 234 }) as DOMRect;
    const env: LayerEnv = { win, query: () => [], hit: () => [document.getElementById('hero') as Element, bg] };
    expect(layerOpen(env)).toBe(false);
    // The same box, with nothing over it that takes the pointer, is a layer.
    expect(layerOpen({ ...env, hit: () => [bg] })).toBe(true);
  });

  describe('popovers and dialogs that are not modal', () => {
    const popovers =
      (id: string): LayerEnv['query'] =>
      (selector) =>
        selector === ':popover-open' ? [document.getElementById(id) as Element] : [];

    it('does not take a tooltip-sized popover for a layer, though the pointer hits it', () => {
      const env = page('<div id="t"></div>', { t: [100, 20, 160, 40] }, popovers('t'));
      expect(layerOpen(env(() => 't'))).toBe(false);
    });

    it('takes a popover that covers most of the window', () => {
      const env = page('<div id="t"></div>', { t: [0, 0, 1280, 234] }, popovers('t'));
      expect(layerOpen(env(() => 't'))).toBe(true);
    });

    it('asks only for dialogs that are modal in effect, so show() on a dialog is no layer', () => {
      const asked: string[] = [];
      layerOpen({
        win,
        query: (s) => {
          asked.push(s);
          return [];
        },
        hit: () => [],
      });
      expect(asked).toContain('dialog[open]:modal');
      expect(asked).not.toContain('dialog[open]');
    });
  });
});

describe('layerShown', () => {
  it('waits until a layer has been open for a while, so a loading overlay never moves the screen', () => {
    let state = layerShown(null, true, 1000, 400);
    expect(state).toEqual({ since: 1000, shown: false });
    state = layerShown(state.since, true, 1300, 400);
    expect(state.shown).toBe(false);
    state = layerShown(state.since, false, 1350, 400);
    expect(state).toEqual({ since: null, shown: false });
  });

  it('shows it once it has stayed, and stops at once when it goes', () => {
    let state = layerShown(1000, true, 1400, 400);
    expect(state.shown).toBe(true);
    state = layerShown(state.since, true, 5000, 400);
    expect(state.shown).toBe(true);
    expect(layerShown(state.since, false, 5001, 400)).toEqual({ since: null, shown: false });
  });
});
