import { describe, expect, it } from 'vitest';
import { JOIN, joinWindow } from './joinWindow.ts';

describe('joinWindow', () => {
  it('starts closed', () => {
    const w = joinWindow();
    expect(w.isOpen(1000)).toBe(false);
    expect(w.remaining(1000)).toBe(0);
  });

  it('stays open for JOIN after the last extension', () => {
    const w = joinWindow();
    w.extend(1000);
    expect(w.isOpen(1000 + JOIN - 1)).toBe(true);
    expect(w.isOpen(1000 + JOIN)).toBe(false);
    w.extend(2000);
    expect(w.remaining(2000)).toBe(JOIN);
  });

  it('closes at once', () => {
    const w = joinWindow();
    w.extend(1000);
    w.close();
    expect(w.isOpen(1001)).toBe(false);
  });
});
