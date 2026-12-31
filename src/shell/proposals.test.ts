import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { NamedThing } from '../shared/names.ts';
import { existingScreen, optionSource, sourceFrame } from './proposals.ts';

const frame = (id: string, path: string, variant?: string): FrameModel => ({
  id,
  path,
  device: 'Laptop',
  x: 0,
  y: 0,
  ...(variant && { variant: { name: variant, of: 'a' } }),
});
const frames = [frame('a', '/'), frame('b', '/orders'), frame('v', '/orders', 'Roomy')];
const names: NamedThing[] = [
  { name: 'Orders · /orders · Laptop', kind: 'screen', page: '/orders', device: 'Laptop', frameId: 'b' },
];
const p = (screen: string) => ({ screen, name: 'X', changes: [] });

describe('optionSource', () => {
  it('finds the ordinary screen on that page, and no other', () => {
    expect(optionSource('/orders', frames)?.id).toBe('b');
    expect(optionSource('/nowhere', frames)).toBeUndefined();
    expect(optionSource(undefined, frames)).toBeUndefined();
  });

  it("isn't another option or a variant", () => {
    const option = { ...frame('o', '/orders'), optionOf: 'b' };
    expect(optionSource('/orders', [option, frame('v', '/orders', 'Roomy')])).toBeUndefined();
  });
});

describe('sourceFrame', () => {
  it('finds the screen by copied name, then by path (never a variant), else the active one', () => {
    expect(sourceFrame(p('orders · /orders · laptop'), frames, names)?.id).toBe('b');
    expect(sourceFrame(p('/orders'), frames, [])?.id).toBe('b');
    expect(sourceFrame(p('somewhere'), frames, [], frames[0])?.id).toBe('a');
  });
});

describe('existingScreen with no size named', () => {
  const on = (id: string, device: string): FrameModel => ({ id, path: '/__canvas-draft/plan', device, x: 0, y: 0 });

  it('takes a screen of the page at any size, the size asked about first', () => {
    const r = { page: '/__canvas-draft/plan', device: 'Laptop', anySize: true };
    expect(existingScreen(r, [on('t', 'Tablet')])?.id).toBe('t');
    expect(existingScreen(r, [on('t', 'Tablet'), on('l', 'Laptop')])?.id).toBe('l');
    expect(existingScreen(r, [{ ...on('v', 'Tablet'), variant: { name: 'V', of: 'a' } }])).toBeUndefined();
  });

  it('adds where a size was named that no screen of it shows', () => {
    expect(existingScreen({ page: '/__canvas-draft/plan', device: 'Laptop' }, [on('t', 'Tablet')])).toBeUndefined();
  });
});

describe('existingScreen', () => {
  const at = (id: string, path: string, device: string, variant = false) => ({
    id,
    path,
    device,
    x: 0,
    y: 0,
    ...(variant && { variant: { name: 'V', of: 'a' } }),
  });

  it('finds an ordinary screen on that page at that size, ignoring its hash', () => {
    const frames = [at('v', '/a', 'Mobile', true), at('m', '/a#top', 'Mobile'), at('l', '/a', 'Laptop')];
    expect(existingScreen({ page: '/a', device: 'Mobile' }, frames)?.id).toBe('m');
  });

  it('takes the default size when none is asked for', () => {
    expect(existingScreen({ page: '/a' }, [at('l', '/a', 'Laptop')])?.id).toBe('l');
  });

  it('finds none on another page or size', () => {
    expect(existingScreen({ page: '/b' }, [at('l', '/a', 'Laptop')])).toBeUndefined();
    expect(existingScreen({ page: '/a', device: 'Tablet' }, [at('l', '/a', 'Laptop')])).toBeUndefined();
  });
});
