// Where things go on the board.

import { samePage } from '../shared/paths.ts';
import { type Board, deviceOf, FRAME_GAP, type FrameModel, NOTE_ANGLE, NOTE_SIZE, newId, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { freeRow } from './freeSpace.ts';
import { DOC_HEIGHT, type Heights } from './shapes.ts';
import { type Box, deviceByName, LABEL_SPACE } from './viewport.ts';

/**
 * A new frame to the right of everything, top-aligned with the frames, and clear of notes and cards as they're drawn
 * (`heights`, where known): further right where one is in the way.
 */
export function placeFrame(
  board: Board,
  path: string,
  device: string,
  sizes: Record<string, Size>,
  heights: Heights = {},
): FrameModel {
  const right = Math.max(...board.frames.map((f) => f.x + sizeOf(f, sizes).width), 0);
  const top = board.frames.length ? Math.min(...board.frames.map((f) => f.y)) : 0;
  const { width, height } = deviceByName(device);
  const [x] = freeRow(board, sizes, heights, {
    after: { x: right, y: top, width: 0, height: 0 },
    widths: [width],
    height,
  });
  return { id: newId('f'), path, device, x: board.frames.length ? x : 0, y: top };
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
