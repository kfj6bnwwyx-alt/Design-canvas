// A page shown at several sizes together: screens that came from "Show at other sizes", with the one they came from,
// share a `sizeSet` id. Dragging one moves them all (unless Alt is held), and each can be detached or deleted alone.

import { type Board, type FrameModel, newId, sizeOf } from '../model/board.ts';
import { withFrameChanged } from '../model/boardChanges.ts';
import { MAX_COORD } from '../model/boardParse.ts';
import { freeRow } from '../model/freeSpace.ts';
import type { Heights } from '../model/shapes.ts';
import { deviceByName, type Size } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { FULL_BOARD, fitsAt, NO_ROOM } from './duplicates.ts';

type Sizes = Record<string, Size>;

/** The screens in `frame`'s set, itself included; just itself when it's in none, or the rest were deleted. */
export function setMembers(frames: FrameModel[], frame: FrameModel): FrameModel[] {
  const { sizeSet } = frame;
  return sizeSet ? frames.filter((f) => f.sizeSet === sizeSet) : [frame];
}

/** Whether `frame` is shown at other sizes with it, as a set. */
export const inSizeSet = (frames: FrameModel[], frame: FrameModel): boolean => setMembers(frames, frame).length > 1;

/** `d` cut down so every one of `vs` moved by it stays inside where a saved board can be read. */
function keptInside(d: number, vs: number[]): number {
  const low = -MAX_COORD - Math.min(...vs);
  const high = MAX_COORD - Math.max(...vs);
  return Math.min(Math.max(d, low), high);
}

/**
 * A screen moved to x, y, taking the rest of its set with it unless it moves `alone`. The move stops where any of them
 * would leave the part of the board a saved one can be read from, so a reload drops none and the set keeps its shape.
 */
export function withFrameMoved(b: Board, id: string, at: { x: number; y: number }, alone = false): Board {
  const frame = b.frames.find((f) => f.id === id);
  if (!frame) return b;
  const members = alone ? [frame] : setMembers(b.frames, frame);
  const dx = keptInside(
    at.x - frame.x,
    members.map((f) => f.x),
  );
  const dy = keptInside(
    at.y - frame.y,
    members.map((f) => f.y),
  );
  const moving = new Set(members.map((f) => f.id));
  return { ...b, frames: b.frames.map((f) => (moving.has(f.id) ? { ...f, x: f.x + dx, y: f.y + dy } : f)) };
}

/** What showing a page at other sizes adds: the new screens, and the set they and their source share. */
export interface SizeRow {
  set: string;
  frames: FrameModel[];
}

/**
 * `source`'s page at each of `devices`, in a row to its right, top-aligned with it and clear of everything else on
 * the board. They join `source`'s set, or a new one. Only as many as a saved board keeps, and only those with room
 * before its edge: none is stacked there.
 */
export function sizeRow(b: Board, source: FrameModel, wanted: string[], sizes: Sizes, heights: Heights = {}): SizeRow {
  const set = source.sizeSet ?? newId('s');
  // No more than a saved board keeps: a reload would drop the rest.
  const devices = wanted.slice(0, Math.max(0, MAX_SCREENS - b.frames.length));
  const widths = devices.map((d) => deviceByName(d).width);
  const box = { x: source.x, y: source.y, width: sizeOf(source, sizes).width, height: 0 };
  const xs = freeRow(b, sizes, heights, {
    after: box,
    widths,
    height: Math.max(0, ...devices.map((d) => deviceByName(d).height)),
  });
  const frames = devices
    .map((device, i) => ({
      id: newId('f'),
      path: source.path,
      device,
      x: xs[i],
      y: source.y,
      ...(source.name && { name: source.name }),
      sizeSet: set,
    }))
    .filter((f) => fitsAt(f.x, deviceByName(f.device).width));
  return { set, frames };
}

/** Why `devices` can't all be shown beside `source` now, to show on the greyed-out control; null when they can. */
export function whyNoSizes(b: Board, source: FrameModel, devices: string[], sizes: Sizes): string | null {
  const room = MAX_SCREENS - b.frames.length;
  if (room < devices.length) return room < 1 ? FULL_BOARD : `${FULL_BOARD}: room for ${room} more`;
  return sizeRow(b, source, devices, sizes).frames.length < devices.length ? NO_ROOM : null;
}

/** The board with a row of sizes added, and their source in their set. */
export function withSizeRow(b: Board, sourceId: string, row: SizeRow): Board {
  if (!row.frames.length) return b;
  const marked = withFrameChanged(b, sourceId, (f) => ({ ...f, sizeSet: row.set }));
  return { ...marked, frames: [...marked.frames, ...row.frames] };
}

/** The board with `id` out of its set; the last one left in a set leaves it too. */
export function withDetached(b: Board, id: string): Board {
  const frame = b.frames.find((f) => f.id === id);
  if (!frame?.sizeSet) return b;
  const rest = setMembers(b.frames, frame).filter((f) => f.id !== id);
  const leaving = new Set([id, ...(rest.length === 1 ? [rest[0].id] : [])]);
  return {
    ...b,
    frames: b.frames.map((f) => {
      if (!leaving.has(f.id)) return f;
      const { sizeSet: _, ...kept } = f;
      return kept;
    }),
  };
}
