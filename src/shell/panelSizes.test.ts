import { describe, expect, it } from 'vitest';
import { clampSize, draggedSize, keyedSize, limitsFor, parseSizes } from './panelSizes.ts';

const win = { width: 1280, height: 800 };
const wide = { width: 1600, height: 900 };
const small = { width: 600, height: 400 };

describe('limitsFor', () => {
  it('keeps the fixed range in a large window', () => {
    expect(limitsFor('panel', wide)).toEqual({ min: 200, max: 560, initial: 240 });
    expect(limitsFor('claude', wide)).toEqual({ min: 260, max: 560, initial: 320 });
  });
  it('gives each side panel no more than two fifths of the window', () => {
    expect(limitsFor('panel', win).max).toBe(512);
    expect(limitsFor('claude', win).max).toBe(512);
    expect(limitsFor('claude', small).max).toBe(260);
  });
  it('lowers the top to a share of a small window, never under the minimum', () => {
    expect(limitsFor('panel', small).max).toBe(240);
    expect(limitsFor('panel', { width: 300, height: 300 }).max).toBe(200);
    expect(limitsFor('activity', small).max).toBe(200);
  });
});

describe('clampSize', () => {
  it('holds a size between the limits and rounds it', () => {
    expect(clampSize('panel', 50, win)).toBe(200);
    expect(clampSize('panel', 9000, wide)).toBe(560);
    expect(clampSize('claude', 300.6, win)).toBe(301);
    expect(clampSize('panel', 9000, small)).toBe(240);
  });
  it('falls back to the initial size for a non-number', () => {
    expect(clampSize('panel', Number.NaN, win)).toBe(240);
  });
});

describe('keyedSize', () => {
  it('moves the right panel with its separator: left widens it', () => {
    expect(keyedSize('panel', 'ArrowLeft', false, 240, win)).toBe(256);
    expect(keyedSize('panel', 'ArrowRight', false, 240, win)).toBe(224);
    expect(keyedSize('panel', 'ArrowLeft', true, 240, win)).toBe(304);
  });
  it('moves Claude’s panel with its right edge: right widens it', () => {
    expect(keyedSize('claude', 'ArrowRight', false, 320, win)).toBe(336);
  });
  it('moves the Claude panel with its right edge: right widens it', () => {
    expect(keyedSize('claude', 'ArrowRight', false, 320, win)).toBe(336);
    expect(draggedSize('claude', 320, 300, 340, win)).toBe(360);
  });
  it('moves Activity with its top edge: up makes it taller', () => {
    expect(keyedSize('activity', 'ArrowUp', false, 200, win)).toBe(216);
    expect(keyedSize('activity', 'ArrowDown', false, 200, win)).toBe(184);
  });
  it('ignores the other axis and other keys, clamps, and jumps on Home and End', () => {
    expect(keyedSize('panel', 'ArrowUp', false, 240, win)).toBeNull();
    expect(keyedSize('activity', 'ArrowLeft', false, 200, win)).toBeNull();
    expect(keyedSize('panel', 'a', false, 240, win)).toBeNull();
    expect(keyedSize('panel', 'ArrowRight', true, 205, win)).toBe(200);
    expect(keyedSize('panel', 'Home', false, 300, win)).toBe(200);
    expect(keyedSize('panel', 'End', false, 300, wide)).toBe(560);
  });
});

describe('draggedSize', () => {
  it('grows the right panel as the pointer goes left', () => {
    expect(draggedSize('panel', 240, 1000, 940, win)).toBe(300);
    expect(draggedSize('panel', 240, 1000, 1100, win)).toBe(200);
  });
  it('grows Claude’s panel as the pointer goes right, and Activity as it goes up', () => {
    expect(draggedSize('claude', 320, 300, 340, win)).toBe(360);
    expect(draggedSize('activity', 200, 500, 450, win)).toBe(250);
  });
});

describe('parseSizes', () => {
  it('keeps finite numbers of the known kinds only', () => {
    expect(parseSizes(null)).toEqual({});
    expect(parseSizes({ panel: 300, claude: 400, outline: '9', activity: Number.NaN, other: 4 })).toEqual({
      panel: 300,
      claude: 400,
    });
  });
});
