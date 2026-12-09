// Where things go on the board.

import { samePage } from '../shared/paths.ts';
import { type Board, deviceOf, FRAME_GAP, type FrameModel, NOTE_ANGLE, NOTE_SIZE, newId, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { freeRow } from './freeSpace.ts';
import { DOC_HEIGHT, type Heights } from './shapes.ts';
import { type Box, deviceByName, LABEL_SPACE } from './viewport.ts';

/**
 * How tall a new screen on `path` at `device` will be: as tall as a screen already on that page at that width, whose
 * height is known, else its device's.
 */
export function knownHeight(board: Board, path: string, device: string, sizes: Record<string, Size>): number {
  const { width, height } = deviceByName(device);
  const same = board.frames.find((f) => samePage(f.path, path) && deviceByName(f.device).width === width);
  return same ? sizeOf(same, sizes).height : height;
}

/**
 * A new frame to the right of everything, top-aligned with the frames, and clear of notes and cards as they're drawn
 * (`heights`, where known), by the height it will have (`height`, or what a screen on that page is). Where something is
 * in the way there, it goes further right, or in a row of its own below the screens, whichever is the shorter way from
 * the first place (`near` is the screen it's for, which the row below starts under): never over anything.
 */
export function placeFrame(
  board: Board,
  path: string,
  device: string,
  sizes: Record<string, Size>,
  heights: Heights = {},
  more: { height?: number; near?: FrameModel } = {},
): FrameModel {
  const made = (x: number, y: number) => ({ id: newId('f'), path, device, x, y });
  if (!board.frames.length) return made(0, 0);
  const rights = board.frames.map((f) => f.x + sizeOf(f, sizes).width);
  const right = Math.max(...rights);
  const top = Math.min(...board.frames.map((f) => f.y));
  const { width } = deviceByName(device);
  const height = more.height ?? knownHeight(board, path, device, sizes);
  const row = (after: { x: number; y: number }) =>
    freeRow(board, sizes, heights, { after: { ...after, width: 0, height: 0 }, widths: [width], height })[0];
  const beside = row({ x: right, y: top });
  const first = right + FRAME_GAP;
  if (beside === first) return made(beside, top);
  const near = more.near ?? board.frames[rights.indexOf(right)];
  const below = Math.max(...board.frames.map((f) => f.y + sizeOf(f, sizes).height)) + FRAME_GAP + LABEL_SPACE;
  const underX = row({ x: near.x - FRAME_GAP, y: below });
  // The row below is the shorter way when it's nearer the first place than going further right is.
  const shorter = Math.hypot(underX - first, below - top) < beside - first;
  return shorter ? made(underX, below) : made(beside, top);
}

/** Line frames up left to right in their current order, top-aligned, evenly spaced. */
export function tidyUp(frames: FrameModel[]): FrameModel[] {
  if (!frames.length) return frames;
  const ordered = [...frames].sort((a, b) => a.x - b.x || a.y - b.y);
  const top = Math.min(...frames.map((f) => f.y));
  let x = ordered[0].x;
  const placed = new Map<string, { x: number; y: number }>();
  for (const f of ordered) {
    placed.set(f.id, { x, y: top });
    x += deviceOf(f).width + FRAME_GAP;
  }
  return frames.map((f) => ({ ...f, ...placed.get(f.id) }));
}

/** World-space box around everything (frame labels included), for zoom to fit. Unmeasured cards count at a default height. */
export function boundsOf(board: Board, sizes: Record<string, Size>, heights: Heights = {}): Box | null {
  const boxes: Box[] = [
    ...board.frames.map((f) => ({ x: f.x, y: f.y - LABEL_SPACE, ...grow(sizeOf(f, sizes)) })),
    ...board.notes.map((n) => ({ x: n.x - NOTE_OVERHANG.x, y: n.y - NOTE_OVERHANG.y, ...NOTE_TILTED })),
    ...(board.docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: heights[d.id] ?? DOC_HEIGHT })),
    ...board.connectors
      .flatMap((c) => [c.from, c.to])
      .flatMap((e) => ('x' in e ? [{ ...e, width: 0, height: 0 }] : [])),
  ];
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

const grow = (s: Size) => ({ width: s.width, height: s.height + LABEL_SPACE });

// How far a tilted note reaches beyond its untilted box.
const COS = Math.cos((NOTE_ANGLE * Math.PI) / 180);
const SIN = Math.abs(Math.sin((NOTE_ANGLE * Math.PI) / 180));
const NOTE_TILTED = {
  width: NOTE_SIZE.width * COS + NOTE_SIZE.height * SIN,
  height: NOTE_SIZE.width * SIN + NOTE_SIZE.height * COS,
};
const NOTE_OVERHANG = {
  x: (NOTE_TILTED.width - NOTE_SIZE.width) / 2,
  y: (NOTE_TILTED.height - NOTE_SIZE.height) / 2,
};

/**
 * Screens going from one page to another: those that can go, and those that would only repeat a screen already showing
 * it at that size, which come off the board.
 */
export function planSwap(frames: FrameModel[], from: string, to: string) {
  const already = frames.filter((f) => !f.variant && f.path !== from && samePage(f.path, to));
  const moving = frames.filter((f) => f.path === from);
  const stayingFor = (f: FrameModel) => already.find((a) => a.device === f.device);
  return {
    move: moving.filter((f) => !stayingFor(f)),
    drop: moving.flatMap((f) => {
      const stays = stayingFor(f);
      return stays ? [{ frame: f, stays }] : [];
    }),
  };
}
