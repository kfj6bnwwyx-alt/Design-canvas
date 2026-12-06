import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { pageMovedSnapshot } from './pageMoves.ts';

const frame = (id: string, path: string) => ({ id, path, device: 'Laptop', x: 0, y: 0 });
const step = (...frames: ReturnType<typeof frame>[]) => ({ board: { frames } as unknown as Board, edits: 1 });
const paths = (s: ReturnType<typeof step>) => s.board.frames.map((f) => f.path);

describe('pageMovedSnapshot', () => {
  const moved = pageMovedSnapshot('f10', '/slowgo', '/feed');

  it('puts the screen at its new address in a step that had it at the old one, and changes nothing else', () => {
    const s = moved(step(frame('f9', '/slowgo'), frame('f10', '/slowgo')));
    expect(paths(s)).toEqual(['/slowgo', '/feed']);
    expect(s.edits).toBe(1);
  });

  it('leaves a step where the screen was somewhere else, so undoing the Page field still goes back', () => {
    const before = step(frame('f10', '/x'));
    expect(moved(before)).toBe(before);
  });
});
