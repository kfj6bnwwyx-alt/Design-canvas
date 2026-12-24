// What's typed into the form for a new screen (NewScreenForm.tsx), and where one of a chosen size goes.

import { isPath } from '../shared/paths.ts';
import { type Board, clampFrameHeight, type FrameModel, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import type { Drawn } from './drawnSize.ts';
import { nearestFree } from './freeSpace.ts';
import type { Heights } from './shapes.ts';
import { deviceByName } from './viewport.ts';

/** A size chosen by name, with a height of its own or none to follow the page. */
export interface ScreenSize {
  device: string;
  height?: number;
}

/** The path typed, with its leading slash put on if it was left off; null when it isn't a path on the app. */
export function typedPath(text: string): string | null {
  const typed = text.trim();
  if (!typed) return null;
  const path = typed.startsWith('/') ? typed : `/${typed}`;
  return isPath(path) ? path : null;
}

/** The height typed, within what a screen can be; none for an empty field, or one with no number in it. */
export function typedHeight(text: string): number | undefined {
  const value = Number(text.trim());
  return value > 0 && Number.isFinite(value) ? clampFrameHeight(value) : undefined;
}

/** A screen of this size in the nearest free place by `beside`, the screen in use. */
export function drawnBeside(
  board: Board,
  sizes: Record<string, Size>,
  heights: Heights,
  beside: FrameModel,
  { device, height }: ScreenSize,
): Drawn {
  const { width, height: own } = deviceByName(device);
  const size = { width, height: height ?? own };
  const from = { x: beside.x, y: beside.y, ...sizeOf(beside, sizes) };
  const spot = nearestFree(board, sizes, heights, { from, ...size });
  return { box: { ...spot, ...size }, device, ...(height !== undefined && { height }) };
}
