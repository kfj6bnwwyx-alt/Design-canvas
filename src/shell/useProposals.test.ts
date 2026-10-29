import { describe, expect, it } from 'vitest';
import type { NamedThing } from '../shared/names.ts';
import type { FrameModel } from './board.ts';
import { sourceFrame } from './useProposals.ts';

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

describe('sourceFrame', () => {
  it('finds the screen by copied name, then by path (never a variant), else the active one', () => {
    expect(sourceFrame(p('orders · /orders · laptop'), frames, names)?.id).toBe('b');
    expect(sourceFrame(p('/orders'), frames, [])?.id).toBe('b');
    expect(sourceFrame(p('somewhere'), frames, [], frames[0])?.id).toBe('a');
  });
});
