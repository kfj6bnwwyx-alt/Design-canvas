// Screens the canvas placed before their pages were measured. A screen nobody has sized follows its page's height,
// which isn't known until the page has loaded and said (fit.ts), so a grid or a row laid out meanwhile reserved the
// device's height and then grew over what was below. Each such layout is remembered here, in memory only, for a while,
// and laid out again when a member's height changes, as long as nobody has touched it: no screen of it moved,
// resized or taken off, so what a person placed is never moved. A board opened from its file has none of these, so
// opening the canvas moves nothing.

import type { ArrangeRequest } from '../shared/screenCommands.ts';
import { type Board, type FrameModel, sizeOf } from './board.ts';
import { arrangeScreens } from './boardArrange.ts';
import type { Size } from './camera.ts';
import { fitsAt } from './duplicates.ts';
import { freeRow } from './freeSpace.ts';

/** How long after placing a layout may still change with its pages' heights. A page not measured by then keeps it. */
export const PLACED_LIVE_MS = 60_000;

/** How a layout was made, to make it again. */
export type PlacedLayout =
  | { kind: 'grid'; request: ArrangeRequest }
  /** A row of other sizes of `source`'s page, beside it. */
  | { kind: 'row'; source: string };

/** What a screen was when placed: if it's any different, someone has touched it. */
interface Rec {
  x: number;
  y: number;
  device: string;
  height?: number;
}

export interface PlacedGroup {
  layout: PlacedLayout;
  /** The screens the layout moves, in the order it laid them. */
  members: string[];
  /** Where it left each member, and the source of a row, which it doesn't move. */
  recorded: Record<string, Rec>;
  /** Each member's drawn height when laid out. */
  heights: Record<string, number>;
  since: number;
}

export interface Move {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

const recOf = ({ x, y, device, height }: FrameModel): Rec => ({
  x,
  y,
  device,
  ...(height !== undefined && { height }),
});
const sameRec = (a: Rec, f: FrameModel) => a.x === f.x && a.y === f.y && a.device === f.device && a.height === f.height;

/** A layout just made: `members` as it left them, and `source` for a row. */
export function placedGroup(
  layout: PlacedLayout,
  members: FrameModel[],
  sizes: Record<string, Size>,
  now: number,
  source?: FrameModel,
): PlacedGroup {
  const recorded = Object.fromEntries([...members, ...(source ? [source] : [])].map((f) => [f.id, recOf(f)]));
  const heights = Object.fromEntries(members.map((f) => [f.id, sizeOf(f, sizes).height]));
  return { layout, members: members.map((f) => f.id), recorded, heights, since: now };
}

/** Whether a screen's height is a guess: one with a height of its own is what it was told. */
export const followsPage = (frame: FrameModel): boolean => frame.height === undefined;

/** `groups` with a new one in, replacing any that shared a member with it: the later layout is the one in force. */
export function withPlaced(groups: PlacedGroup[], group: PlacedGroup): PlacedGroup[] {
  const mine = new Set(group.members);
  return [...groups.filter((g) => !g.members.some((id) => mine.has(id))), group];
}

/** The new left edge and top of each member, or null when the layout can't be made again. */
function laidOut(group: PlacedGroup, board: Board, members: FrameModel[], sizes: Record<string, Size>) {
  const { layout } = group;
  if (layout.kind === 'grid') {
    const placed = arrangeScreens(members, sizes, layout.request);
    return new Map(placed.map((f) => [f.id, { x: f.x, y: f.y }]));
  }
  const source = board.frames.find((f) => f.id === layout.source);
  if (!source) return null;
  const ids = new Set(group.members);
  const xs = freeRow(
    { ...board, frames: board.frames.filter((f) => !ids.has(f.id)) },
    sizes,
    {},
    {
      after: { x: source.x, y: source.y, width: sizeOf(source, sizes).width, height: 0 },
      widths: members.map((f) => sizeOf(f, sizes).width),
      height: Math.max(0, ...members.map((f) => sizeOf(f, sizes).height)),
    },
  );
  if (members.some((f, i) => !fitsAt(xs[i], sizeOf(f, sizes).width))) return null;
  return new Map(members.map((f, i) => [f.id, { x: xs[i], y: source.y }]));
}

/** One group against the board as it is: kept as it was, laid out again, or null when it's over. */
function settled(group: PlacedGroup, board: Board, sizes: Record<string, Size>, now: number) {
  if (now - group.since > PLACED_LIVE_MS) return null;
  const byId = new Map(board.frames.map((f) => [f.id, f]));
  const members = group.members.map((id) => byId.get(id));
  const needed = [...group.members, ...Object.keys(group.recorded).filter((id) => !group.members.includes(id))];
  if (needed.some((id) => !byId.has(id) || !sameRec(group.recorded[id], byId.get(id) as FrameModel))) return null;
  const frames = members as FrameModel[];
  const heights = Object.fromEntries(frames.map((f) => [f.id, sizeOf(f, sizes).height]));
  if (frames.every((f) => heights[f.id] === group.heights[f.id])) return { group, moves: [] };
  const to = laidOut(group, board, frames, sizes);
  const moves: Move[] = frames.flatMap((f) => {
    const at = to?.get(f.id);
    return at && (at.x !== f.x || at.y !== f.y) ? [{ id: f.id, from: { x: f.x, y: f.y }, to: at }] : [];
  });
  const recorded = { ...group.recorded };
  for (const m of moves) recorded[m.id] = { ...recorded[m.id], ...m.to };
  return { group: { ...group, recorded, heights }, moves };
}

/**
 * The groups still in force and the moves to make now: every member of a group whose members' heights have changed
 * since it was laid out, put where the same layout puts them at the heights they have now.
 */
export function reflowPlaced(
  groups: PlacedGroup[],
  board: Board,
  sizes: Record<string, Size>,
  now: number,
): { groups: PlacedGroup[]; moves: Move[] } {
  const kept: PlacedGroup[] = [];
  const moves: Move[] = [];
  for (const group of groups) {
    const next = settled(group, board, sizes, now);
    if (!next) continue;
    kept.push(next.group);
    moves.push(...next.moves);
  }
  return { groups: kept, moves };
}

/** The board with screens moved: only those still where the move found them. */
export function withMoves(board: Board, moves: Move[]): Board {
  const to = new Map(moves.map((m) => [m.id, m]));
  let changed = false;
  const frames = board.frames.map((f) => {
    const m = to.get(f.id);
    if (!m || f.x !== m.from.x || f.y !== m.from.y) return f;
    changed = true;
    return { ...f, ...m.to };
  });
  return changed ? { ...board, frames } : board;
}

/**
 * A step's board with screens moved, for undo's history (`rewrite`): a step that has a screen where it was placed has it
 * where it is now, so laying out again isn't a step of its own to undo, and undoing and redoing keep what it did.
 */
export const movedSnapshot =
  (moves: Move[]) =>
  <S extends { board: Board }>(s: S): S => {
    const board = withMoves(s.board, moves);
    return board === s.board ? s : { ...s, board };
  };
