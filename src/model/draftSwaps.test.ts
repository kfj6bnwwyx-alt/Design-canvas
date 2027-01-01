import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { draftSwaps } from './draftSwaps.ts';

const board = (paths: Record<string, string>) =>
  ({ frames: Object.entries(paths).map(([id, path]) => ({ id, path })) }) as unknown as Board;
const ids = (from: Record<string, string>, to: Record<string, string>) =>
  draftSwaps(board(from), board(to)).map((f) => f.id);

describe('screens another tab took to or from a draft', () => {
  it('are those whose draft was promoted, and those put back', () => {
    expect(ids({ a: '/__canvas-draft/orders', b: '/' }, { a: '/orders', b: '/' })).toEqual(['a']);
    expect(ids({ a: '/orders' }, { a: '/__canvas-draft/orders' })).toEqual(['a']);
  });

  it('are not a page that moved within the app, a draft still shown, or a screen this tab never had', () => {
    expect(ids({ a: '/', b: '/__canvas-draft/x' }, { a: '/two', b: '/__canvas-draft/x', c: '/orders' })).toEqual([]);
  });
});
