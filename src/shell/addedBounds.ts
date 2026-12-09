// What a whole-board fit after an addition must hold: the board as drawn, and the boxes the new things actually take
// (a copy of a tall page isn't measured yet, so the board alone counts it at its device's height).

import type { Board, FrameModel } from './board.ts';
import { knownHeight } from './boardLayout.ts';
import type { Size } from './camera.ts';
import { type Box, deviceByName, LABEL_SPACE } from './viewport.ts';

/** The smallest box holding all of these. */
export function unionBoxes(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

/** The board's bounds (if it has any) grown to hold `more`. */
export function boundsWith(bounds: Box | null, more: Box[]): Box | null {
  const all = bounds ? [bounds, ...more] : more;
  return all.length ? unionBoxes(all) : null;
}

/**
 * The box a screen just added will take, label and all: its own height if it has one, else the height screens on its
 * page are known to have (`knownHeight`, which is what placed it), else its device's. `board` is as it was before.
 */
export function placedBox(board: Board, frame: FrameModel, sizes: Record<string, Size>): Box {
  const height = frame.height ?? knownHeight(board, frame.path, frame.device, sizes);
  return {
    x: frame.x,
    y: frame.y - LABEL_SPACE,
    width: deviceByName(frame.device).width,
    height: height + LABEL_SPACE,
  };
}
