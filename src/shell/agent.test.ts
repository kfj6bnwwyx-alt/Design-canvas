import { describe, expect, it } from 'vitest';
import { parseAgentStatus } from '../shared/agentStatus.ts';
import { markerAt } from './agent.ts';
import type { FrameModel } from './board.ts';

const frames: FrameModel[] = [
  { id: 'v', path: '/orders', device: 'Laptop', x: 0, y: 0, variant: { name: 'A', of: 'o' } },
  { id: 'o', path: '/orders', device: 'Laptop', x: 2000, y: 100 },
  { id: 'h', path: '/#/home', device: 'Mobile', x: 4000, y: 0 },
];

describe('markerAt', () => {
  it('sits on the corner of the screen showing the page, preferring the original to a variant', () => {
    expect(markerAt({ text: 'Working', page: '/orders' }, frames, {})).toEqual({ x: 3280, y: 100 });
  });

  it('follows a screen mid-resize', () => {
    const sizes = { o: { width: 500, height: 500 } };
    expect(markerAt({ text: 'Working', page: '/orders' }, frames, sizes)).toEqual({ x: 2500, y: 100 });
  });

  it('sits on the corner of the element when its screen found it, in view', () => {
    const rects = { o: { 'agent:marker': { rect: { x: 100, y: 40, width: 300, height: 50 }, moved: false } } };
    expect(markerAt({ text: 'Working', page: '/orders', selector: '.card' }, frames, {}, rects)).toEqual({
      x: 2400,
      y: 140,
    });
  });

  it('falls back to the screen when the element is lost, out of view, or not looked for yet', () => {
    const corner = { x: 3280, y: 100 };
    const status = { text: 'Working', page: '/orders', selector: '.card' };
    expect(markerAt(status, frames, {}, { o: { 'agent:marker': null } })).toEqual(corner);
    const below = { rect: { x: 0, y: 5000, width: 10, height: 10 }, moved: false };
    expect(markerAt(status, frames, {}, { o: { 'agent:marker': below } })).toEqual(corner);
    expect(markerAt(status, frames, {}, {})).toEqual(corner);
  });

  it('has nowhere to sit with no page, or a page on no screen', () => {
    expect(markerAt(null, frames, {})).toBeNull();
    expect(markerAt({ text: 'Thinking' }, frames, {})).toBeNull();
    expect(markerAt({ text: 'Working', page: '/nope' }, frames, {})).toBeNull();
  });
});

describe('parseAgentStatus', () => {
  it('reads text and a page', () => {
    expect(parseAgentStatus({ text: ' Building ', page: '/a' })).toEqual({ text: 'Building', page: '/a' });
  });

  it('reads the element on that page, bounded, and none for a status with no page', () => {
    expect(parseAgentStatus({ text: 'a', page: '/a', selector: '.card > h2' })).toEqual({
      text: 'a',
      page: '/a',
      selector: '.card > h2',
    });
    expect(parseAgentStatus({ text: 'a', selector: '.card' })).toEqual({ text: 'a' });
    expect(parseAgentStatus({ text: 'a', page: '/a', selector: 'x'.repeat(2001) })).toEqual({ text: 'a', page: '/a' });
    expect(parseAgentStatus({ text: 'a', page: '/a', selector: 4 })).toEqual({ text: 'a', page: '/a' });
    expect(parseAgentStatus({ text: 'a', page: '/a', selector: '  ' })).toEqual({ text: 'a', page: '/a' });
  });

  it('clears on empty or malformed input', () => {
    for (const bad of [null, 'text', {}, { text: '  ' }, { text: 3 }]) expect(parseAgentStatus(bad)).toBeNull();
  });

  it('caps the text and drops a page that is not a path on the app', () => {
    expect(parseAgentStatus({ text: 'x'.repeat(500) })?.text).toHaveLength(120);
    expect(parseAgentStatus({ text: 'a', page: '//evil.example' })).toEqual({ text: 'a' });
    expect(parseAgentStatus({ text: 'a', page: 'https://evil.example' })).toEqual({ text: 'a' });
  });
});
