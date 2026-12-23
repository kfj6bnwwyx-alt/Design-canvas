import { describe, expect, it, vi } from 'vitest';
import { LateMoves } from './lateMoves.ts';

const watched = () => {
  const moves = new LateMoves(1000);
  const onMove = vi.fn();
  moves.watch('a', '/old', onMove, 0);
  return { moves, onMove };
};

describe('LateMoves', () => {
  it('tells of a page that moves itself, and again if it moves on', () => {
    const { moves, onMove } = watched();
    moves.moved('a', '/old', '/old', 10);
    moves.moved('b', '/old', '/', 10);
    expect(onMove).not.toHaveBeenCalled();
    moves.moved('a', '/old', '/check', 500);
    moves.moved('a', '/check', '/', 600);
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it('lets go after a while, once used, and once the screen was sent elsewhere', () => {
    const late = watched();
    late.moves.moved('a', '/old', '/', 2000);
    const used = watched();
    used.moves.forget('a');
    used.moves.moved('a', '/old', '/', 10);
    const sent = watched();
    sent.moves.moved('a', '/set', '/set', 10);
    sent.moves.moved('a', '/old', '/', 20);
    for (const { onMove } of [late, used, sent]) expect(onMove).not.toHaveBeenCalled();
  });
});
