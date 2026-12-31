import type { Board, FrameModel } from '../model/board.ts';
import type { FrameOrigins } from './frameOrigins.ts';

/** What the shell can't draw without. */
export interface Ready {
  board: Board;
  drawn: Board;
  active: FrameModel;
  origins: FrameOrigins;
}

export const readyOf = (
  board: Board | null,
  drawn: Board | null,
  active: FrameModel | undefined,
  origins: FrameOrigins | null,
): Ready | null => (board && drawn && active && origins ? { board, drawn, active, origins } : null);
