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
import { clearOfOthers, freeRow } from './freeSpace.ts';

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

/** What changed place between two boards, as moves. */
function changesBetween(from: Board, to: Board): Move[] {
  const was = new Map(from.frames.map((f) => [f.id, f]));
  return to.frames.flatMap((f) => {
    const old = was.get(f.id);
    return old && (old.x !== f.x || old.y !== f.y)
      ? [{ id: f.id, from: { x: old.x, y: old.y }, to: { x: f.x, y: f.y } }]
      : [];
  });
}

/** `group` told where screens went, so what another layout moved (a row's source) is still where it was left. */
function withRecorded(group: PlacedGroup, moves: Move[]): PlacedGroup {
  const to = new Map(moves.map((m) => [m.id, m.to]));
  if (!Object.keys(group.recorded).some((id) => to.has(id))) return group;
  const recorded = Object.fromEntries(
    Object.entries(group.recorded).map(([id, rec]) => [id, to.has(id) ? { ...rec, ...to.get(id) } : rec]),
  );
  return { ...group, recorded };
}

/**
 * One group against the board as it is: kept as it was, laid out again, or null when it's over. A screen of it that's
 * missing leaves it as it was, to come back with a redo (undoing the placing takes them off the board, which isn't
 * anyone touching them); one that's somewhere else, or another size, ends it. `earlier` is what the layouts before it
 * in this pass moved: a row's source among them is where it was left, and the row is laid out beside it again.
 * A layout that would leave a screen it moved over another is dropped, with nothing moved: a screen on top of another
 * is worse than one left where it was.
 */
function settled(group: PlacedGroup, board: Board, sizes: Record<string, Size>, now: number, earlier: Move[]) {
  if (now - group.since > PLACED_LIVE_MS) return null;
  const mine = withRecorded(group, earlier);
  const byId = new Map(board.frames.map((f) => [f.id, f]));
  const present = Object.keys(mine.recorded).flatMap((id) => byId.get(id) ?? []);
  if (present.some((f) => !sameRec(mine.recorded[f.id], f))) return null;
  if (present.length < Object.keys(mine.recorded).length) return { group: mine, moves: [] };
  const frames = mine.members.map((id) => byId.get(id) as FrameModel);
  const heights = Object.fromEntries(frames.map((f) => [f.id, sizeOf(f, sizes).height]));
  const source = mine.layout.kind === 'row' ? mine.layout.source : null;
  const sourceMoved = earlier.some((m) => m.id === source);
  if (!sourceMoved && frames.every((f) => heights[f.id] === mine.heights[f.id])) return { group: mine, moves: [] };
  const to = laidOut(mine, board, frames, sizes);
  const moves: Move[] = frames.flatMap((f) => {
    const at = to?.get(f.id);
    return at && (at.x !== f.x || at.y !== f.y) ? [{ id: f.id, from: { x: f.x, y: f.y }, to: at }] : [];
  });
  if (!clearOfOthers(withMoves(board, moves), moves, sizes)) return null;
  return { group: withRecorded({ ...mine, heights }, moves), moves };
}

/** The groups in the order they can be laid out: a row after the group its source is a member of. */
function inOrder(groups: PlacedGroup[]): PlacedGroup[] {
  const owner = new Map(groups.flatMap((g) => g.members.map((id) => [id, g] as const)));
  const depth = (g: PlacedGroup, seen: Set<PlacedGroup>): number => {
    if (g.layout.kind !== 'row' || seen.has(g)) return 0;
    const from = owner.get(g.layout.source);
    return from && from !== g ? 1 + depth(from, new Set(seen).add(g)) : 0;
  };
  return groups
    .map((g, i) => ({ g, i, d: depth(g, new Set()) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.g);
}

/**
 * The groups still in force and the moves to make now: every member of a group whose members' heights have changed
 * since it was laid out, put where the same layout puts them at the heights they have now, and a row whose source
 * another layout moved, laid out beside it again. Only members of a group moves, and none is left over another screen.
 */
export function reflowPlaced(
  groups: PlacedGroup[],
  board: Board,
  sizes: Record<string, Size>,
  now: number,
): { groups: PlacedGroup[]; moves: Move[] } {
  let current = board;
  const kept: PlacedGroup[] = [];
  for (const group of inOrder(groups)) {
    const next = settled(group, current, sizes, now, changesBetween(board, current));
    if (!next) continue;
    kept.push(next.group);
    current = withMoves(current, next.moves);
  }
  return { groups: kept, moves: changesBetween(board, current) };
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

/** The groups without those holding a screen that someone has picked up: that's touching it. */
export const withoutHeld = (groups: PlacedGroup[], held: (id: string) => boolean): PlacedGroup[] => {
  const kept = groups.filter((g) => !Object.keys(g.recorded).some(held));
  return kept.length === groups.length ? groups : kept;
};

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
