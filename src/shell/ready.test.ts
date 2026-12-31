import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { readyOf } from './ready.ts';

const board = { frames: [] } as unknown as Board;
const drawn = { frames: [] } as unknown as Board;
const active = { id: 'f1' } as FrameModel;
const origins = {} as FrameOrigins;

describe('readyOf', () => {
  it('is the four things together once all are there', () => {
    expect(readyOf(board, drawn, active, origins)).toEqual({ board, drawn, active, origins });
  });

  it('is nothing while any one is missing', () => {
    expect(readyOf(null, drawn, active, origins)).toBeNull();
    expect(readyOf(board, null, active, origins)).toBeNull();
    expect(readyOf(board, drawn, undefined, origins)).toBeNull();
    expect(readyOf(board, drawn, active, null)).toBeNull();
  });
});
