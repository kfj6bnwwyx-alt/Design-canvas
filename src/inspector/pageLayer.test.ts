// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { type Box, coversWindow, layerOpen } from './pageLayer.ts';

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

describe('layerOpen', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });
  const shown = (el: Element) => {
    el.getBoundingClientRect = () => ({ width: 300, height: 200 }) as DOMRect;
    return el;
  };

  it('is false for a page with nothing open', () => {
    document.body.innerHTML = '<main><p>hi</p></main><dialog></dialog>';
    expect(layerOpen()).toBe(false);
  });

  it('finds an open dialog, or something marked modal, that is showing', () => {
    document.body.innerHTML = '<dialog open></dialog>';
    expect(layerOpen()).toBe(false);
    shown(document.querySelector('dialog') as Element);
    expect(layerOpen()).toBe(true);
    document.body.innerHTML = '<div aria-modal="true"></div>';
    shown(document.querySelector('div') as Element);
    expect(layerOpen()).toBe(true);
  });
});
