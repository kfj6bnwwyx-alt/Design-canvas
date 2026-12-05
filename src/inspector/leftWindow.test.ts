// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { leftWindow } from './leftWindow.ts';

describe('leftWindow', () => {
  const p = document.createElement('p');
  it('is an out with nothing on the other side', () => {
    expect(leftWindow({ target: p, relatedTarget: null })).toBe(true);
    expect(leftWindow({ target: p, relatedTarget: document.body })).toBe(false);
  });
  it('isn’t going into a frame inside the page', () => {
    expect(leftWindow({ target: document.createElement('iframe'), relatedTarget: null })).toBe(false);
  });
});
