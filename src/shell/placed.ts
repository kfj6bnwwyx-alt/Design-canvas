// Screens the canvas placed before their pages were measured. A screen nobody has sized follows its page's height,
// which isn't known until the page has loaded and said (fit.ts), so a grid or a row laid out meanwhile reserved the
// device's height and then grew over what was below. Each such layout is remembered here, in memory only, for a while,
// and laid out again when a member's height changes, as long as nobody has touched it: no screen of it moved,
// resized or taken off, so what a person placed is never moved. A board opened from its file has none of these, so
// opening the canvas moves nothing.

import { type Board, type FrameModel, sizeOf } from '../model/board.ts';
import { clearOfOthers, freeRow, obstaclesFor } from '../model/freeSpace.ts';
import type { Heights } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import type { ArrangeRequest } from '../shared/screenCommands.ts';
import { arrangeWith } from './boardArrange.ts';
import { fitsAt } from './duplicates.ts';
import type { Rider } from './headingRiders.ts';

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
  /** A row's source moved while its screens were off the board (the placing undone): lay it out beside it when back. */
  stale?: boolean;
  /** Where a grid was first laid from (its top left), which laying it out again starts from. */
  origin?: { x: number; y: number };
  /** The headings a grid carried along (headingRiders.ts), and where it left each: one moved since stays put. */
  riding?: Riding;
  since: number;
}

/** Headings carried along with a layout, and where it left them. */
export interface Riding {
  riders: Rider[];
  at: Record<string, { x: number; y: number }>;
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
  origin?: { x: number; y: number },
  riding?: Riding,
): PlacedGroup {
  const recorded = Object.fromEntries([...members, ...(source ? [source] : [])].map((f) => [f.id, recOf(f)]));
  const heights = Object.fromEntries(members.map((f) => [f.id, sizeOf(f, sizes).height]));
  return {
    layout,
    members: members.map((f) => f.id),
    recorded,
    heights,
    ...(origin && { origin }),
    ...(riding?.riders.length && { riding }),
    since: now,
  };
}

/** Whether a screen's height is a guess: one with a height of its own is what it was told. */
export const followsPage = (frame: FrameModel): boolean => frame.height === undefined;

/** `groups` with a new one in, replacing any that shared a member with it: the later layout is the one in force. */
export function withPlaced(groups: PlacedGroup[], group: PlacedGroup): PlacedGroup[] {
  const mine = new Set(group.members);
  return [...groups.filter((g) => !g.members.some((id) => mine.has(id))), group];
}

/** What a layout of a group goes around, and what it follows. */
interface Around {
  /** The note and card heights the board knows. */
  cards: Heights;
  /** Rows of other sizes laid out beside the group's screens, which follow it. */
  beside: Set<string>;
  /** Screens whose move means the group is to be laid out again: the group its row's source is a member of. */
  follows: Set<string>;
}

/** What a layout in one pass knows: what the layouts before it moved, and what it goes around and follows. */
interface Pass {
  earlier: Move[];
  on: Around;
}

/** The new left edge and top of each member, or null when the layout can't be made again. */
function laidOut(group: PlacedGroup, board: Board, members: FrameModel[], sizes: Record<string, Size>, on: Around) {
  const { layout } = group;
  if (layout.kind === 'grid') {
    const own = new Set([...group.members, ...on.beside]);
    const riders = stillRiding(group, board);
    const riding = new Set(riders.map((r) => r.id));
    const rest = board.headings ? { ...board, headings: board.headings.filter((h) => !riding.has(h.id)) } : board;
    const out = arrangeWith(members, sizes, layout.request, {
      obstacles: obstaclesFor(rest, sizes, on.cards, own),
      origin: group.origin,
      riders,
    });
    return new Map([...out.frames.map((f) => [f.id, { x: f.x, y: f.y }] as const), ...out.headings]);
  }
  const source = board.frames.find((f) => f.id === layout.source);
  if (!source) return null;
  const ids = new Set(group.members);
  const xs = freeRow({ ...board, frames: board.frames.filter((f) => !ids.has(f.id)) }, sizes, on.cards, {
    after: { x: source.x, y: source.y, width: sizeOf(source, sizes).width, height: 0 },
    widths: members.map((f) => sizeOf(f, sizes).width),
    height: Math.max(0, ...members.map((f) => sizeOf(f, sizes).height)),
  });
  if (members.some((f, i) => !fitsAt(xs[i], sizeOf(f, sizes).width))) return null;
  return new Map(members.map((f, i) => [f.id, { x: xs[i], y: source.y }]));
}

/** The riders of a group whose headings are still where it left them: one someone moved stays where they put it. */
function stillRiding(group: PlacedGroup, board: Board) {
  const { riding } = group;
  if (!riding) return [];
  const here = new Map((board.headings ?? []).map((h) => [h.id, h]));
  return riding.riders.filter((r) => {
    const h = here.get(r.id);
    const at = riding.at[r.id];
    return !!h && !!at && h.x === at.x && h.y === at.y;
  });
}

interface Placed {
  id: string;
  x: number;
  y: number;
}

/** What of `from` is somewhere else in `to`, as moves. */
function movedBetween(from: Placed[], to: Placed[]): Move[] {
  const was = new Map(from.map((f) => [f.id, f]));
  return to.flatMap((f) => {
    const old = was.get(f.id);
    return old && (old.x !== f.x || old.y !== f.y)
      ? [{ id: f.id, from: { x: old.x, y: old.y }, to: { x: f.x, y: f.y } }]
      : [];
  });
}

/** What changed place between two boards, as moves: screens, and headings carried along with them. */
function changesBetween(from: Board, to: Board): Move[] {
  return [...movedBetween(from.frames, to.frames), ...movedBetween(from.headings ?? [], to.headings ?? [])];
}

/** The group told where its headings went. */
function withHeadingsAt(group: PlacedGroup, moves: Move[]): PlacedGroup {
  if (!group.riding) return group;
  const to = new Map(moves.map((m) => [m.id, m.to]));
  const at = Object.fromEntries(Object.entries(group.riding.at).map(([id, p]) => [id, to.get(id) ?? p]));
  return { ...group, riding: { ...group.riding, at } };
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

/** The moves that put each of `frames` (and headings) where `to` has it. */
function movesTo(frames: Placed[], to: Map<string, { x: number; y: number }> | null): Move[] {
  return frames.flatMap((f) => {
    const at = to?.get(f.id);
    return at && (at.x !== f.x || at.y !== f.y) ? [{ id: f.id, from: { x: f.x, y: f.y }, to: at }] : [];
  });
}

/** Whether the group's screens, as they'd stand, cover nothing but the rows laid out beside them, which follow. */
function coversNothing(group: PlacedGroup, board: Board, sizes: Record<string, Size>, on: Around): boolean {
  const without = { ...board, frames: board.frames.filter((f) => !on.beside.has(f.id)) };
  return clearOfOthers(without, group.members, sizes, on.cards);
}

/**
 * One group against the board as it is: kept as it was, laid out again, or null when it's over. A screen of it that's
 * missing leaves it as it was, to come back with a redo (undoing the placing takes them off the board, which isn't
 * anyone touching them); one that's somewhere else, or another size, ends it. `earlier` is what the layouts before it
 * in this pass moved: when the group a row follows moved, the row is laid out beside its source again, and one whose
 * screens are off the board does it when they're back. A layout goes around everything it mustn't move (screens, notes
 * and cards), so it always has room; if it still would leave a screen of it over something, nothing is moved.
 */
function settled(group: PlacedGroup, board: Board, sizes: Record<string, Size>, now: number, pass: Pass) {
  if (now - group.since > PLACED_LIVE_MS) return null;
  const { earlier, on } = pass;
  const mine = withRecorded(group, earlier);
  const byId = new Map(board.frames.map((f) => [f.id, f]));
  const present = Object.keys(mine.recorded).flatMap((id) => byId.get(id) ?? []);
  if (present.some((f) => !sameRec(mine.recorded[f.id], f))) return null;
  const followed = !!mine.stale || earlier.some((m) => on.follows.has(m.id));
  if (present.length < Object.keys(mine.recorded).length)
    return { group: followed ? { ...mine, stale: true } : mine, moves: [] };
  const frames = mine.members.map((id) => byId.get(id) as FrameModel);
  const heights = Object.fromEntries(frames.map((f) => [f.id, sizeOf(f, sizes).height]));
  if (!followed && frames.every((f) => heights[f.id] === mine.heights[f.id])) return { group: mine, moves: [] };
  const to = laidOut(mine, board, frames, sizes, on);
  const moves = [...movesTo(frames, to), ...movesTo(stillRidingHeadings(mine, board), to)];
  if (!coversNothing(mine, withMoves(board, moves), sizes, on)) return null;
  const { stale: _done, ...laid } = mine;
  return { group: withHeadingsAt(withRecorded({ ...laid, heights }, moves), moves), moves };
}

/** For each group, the rows laid out beside its screens, and the screens of the group its own row's source is in. */
function aroundEach(groups: PlacedGroup[], cards: Heights): Map<PlacedGroup, Around> {
  const owner = new Map(groups.flatMap((g) => g.members.map((id) => [id, g] as const)));
  const sourceOf = (g: PlacedGroup) => (g.layout.kind === 'row' ? owner.get(g.layout.source) : undefined);
  return new Map(
    groups.map((g) => {
      const rows = groups.filter((r) => r !== g && sourceOf(r) === g);
      const from = sourceOf(g);
      return [
        g,
        {
          cards,
          beside: new Set(rows.flatMap((r) => r.members)),
          follows: new Set(from && from !== g ? from.members : []),
        },
      ];
    }),
  );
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
  cards: Heights = {},
): { groups: PlacedGroup[]; moves: Move[] } {
  const around = aroundEach(groups, cards);
  let current = board;
  const kept: PlacedGroup[] = [];
  for (const group of inOrder(groups)) {
    const on = around.get(group) as Around;
    const next = settled(group, current, sizes, now, { earlier: changesBetween(board, current), on });
    if (!next) continue;
    kept.push(next.group);
    current = withMoves(current, next.moves);
  }
  return { groups: kept, moves: changesBetween(board, current) };
}

/** The headings of the group that still ride with it, as they stand. */
const stillRidingHeadings = (group: PlacedGroup, board: Board) => {
  const ids = new Set(stillRiding(group, board).map((r) => r.id));
  return (board.headings ?? []).filter((h) => ids.has(h.id));
};

/** `items` with the moves made: only those still where the move found them. The same list when none was. */
function moved<T extends Placed>(items: T[], to: Map<string, Move>): T[] {
  let changed = false;
  const out = items.map((f) => {
    const m = to.get(f.id);
    if (!m || f.x !== m.from.x || f.y !== m.from.y) return f;
    changed = true;
    return { ...f, ...m.to };
  });
  return changed ? out : items;
}

/** The board with screens, and the headings carried with them, moved: only those still where the move found them. */
export function withMoves(board: Board, moves: Move[]): Board {
  const to = new Map(moves.map((m) => [m.id, m]));
  const frames = moved(board.frames, to);
  const headings = board.headings && moved(board.headings, to);
  if (frames === board.frames && headings === board.headings) return board;
  return { ...board, frames, ...(headings && { headings }) };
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
