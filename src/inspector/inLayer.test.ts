// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { inLayer } from './inLayer.ts';

const at = (html: string) => {
  document.body.innerHTML = html;
  return document.querySelector('p') as HTMLElement;
};

describe('inLayer', () => {
  it('is in a dialog, a menu, a popover or a fixed box', () => {
    for (const around of [
      '<dialog>',
      '<div role="dialog">',
      '<div role="menu">',
      '<div popover>',
      '<div style="position: fixed">',
    ]) {
      expect(inLayer(at(`${around}<section><p>x</p></section>`)), around).toBe(true);
    }
  });

  it('is not in an ordinary part of the page', () => {
    expect(inLayer(at('<main><p>x</p></main>'))).toBe(false);
  });
});
