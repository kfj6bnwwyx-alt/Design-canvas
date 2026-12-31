// A three-way merge of the saved board: what this tab holds (`mine`), what the project holds now (`theirs`), and the
// board they both started from (`base`, the one this tab last loaded or saved). By item id, and by field within one
// item, so two tabs that changed different things lose neither (SPEC.md "Saved board").

import type { Board } from './board.ts';
import { type Delta, deltaOf, type Item } from './carriedChange.ts';

/**
 * The lists of things a board holds, by the name of each in `Board`. A new kind of item is merged by adding its name
 * here: a list a board doesn't have yet counts as empty, and one all three boards lack stays absent.
 */
export const COLLECTIONS = ['frames', 'notes', 'docs', 'headings', 'connectors'] as const;
type Collection = (typeof COLLECTIONS)[number];

/** Something both sides changed differently: a whole thing (no `field`) when one removed it and the other changed it. */
export interface Clash {
  collection: Collection;
  id: string;
  field?: string;
}

export interface Merged {
  board: Board;
  clashes: Clash[];
}

export interface MergeOptions {
  /** This side's value wins where the two clash (*Keep both*); else the project's does. */
  keepMine?: boolean;
}

type Fields = Record<string, unknown>;
const listOf = (b: Board, name: Collection): Item[] => (b as unknown as Record<string, Item[] | undefined>)[name] ?? [];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** One thing changed on both sides: each field as the side that changed it has it, the winner's where both did. */
function mergedFields(base: Fields, mine: Fields, theirs: Fields, keepMine: boolean): { item: Item; fields: string[] } {
  const out: Fields = {};
  const clashed: string[] = [];
  for (const key of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    const [b, m, t] = [base[key], mine[key], theirs[key]];
    let value = t;
    if (same(m, t) || same(t, b)) value = m;
    else if (!same(m, b)) {
      clashed.push(key);
      value = keepMine ? m : t;
    }
    if (value !== undefined) out[key] = value;
  }
  return { item: out as unknown as Item, fields: clashed };
}

/** What each side did to the things of one collection, and the things themselves by id. */
interface Sides {
  was: Map<string, Item>;
  mine: Map<string, Item>;
  theirs: Map<string, Item>;
  dm: Delta<Item>;
  dt: Delta<Item>;
  keepMine: boolean;
}

const byId = (list: Item[]) => new Map(list.map((i) => [i.id, i]));

/** Whether a side added the thing or changed it: either way the thing differs from the one both started with. */
const touched = (d: Delta<Item>, item: Item) => d.changed.has(item.id) || d.added.includes(item);

/** A thing on the project's side: this side removed it, changed it, or left it. */
function fromTheirs(s: Sides, t: Item): { item: Item | null; fields: string[]; whole: boolean } {
  const m = s.mine.get(t.id);
  if (s.dm.removed.has(t.id)) {
    if (!s.dt.changed.has(t.id)) return { item: null, fields: [], whole: false };
    return { item: s.keepMine ? null : t, fields: [], whole: true };
  }
  if (!m || !touched(s.dm, m)) return { item: t, fields: [], whole: false };
  if (!touched(s.dt, t)) return { item: m, fields: [], whole: false };
  const both = mergedFields(
    (s.was.get(t.id) ?? {}) as unknown as Fields,
    m as unknown as Fields,
    t as unknown as Fields,
    s.keepMine,
  );
  return { item: both.item, fields: both.fields, whole: false };
}

/** The merged list of one collection, and what clashed in it. */
function mergedList(name: Collection, base: Item[], mine: Item[], theirs: Item[], keepMine: boolean) {
  const sides: Sides = {
    was: byId(base),
    mine: byId(mine),
    theirs: byId(theirs),
    dm: deltaOf(base, mine),
    dt: deltaOf(base, theirs),
    keepMine,
  };
  const [list, clashes]: [Item[], Clash[]] = [[], []];
  for (const t of theirs) {
    const { item, fields, whole } = fromTheirs(sides, t);
    if (item) list.push(item);
    if (whole) clashes.push({ collection: name, id: t.id });
    for (const field of fields) clashes.push({ collection: name, id: t.id, field });
  }
  // What the project's board doesn't have: this side added it, or the project's removed it (a clash if this side changed it).
  for (const m of mine.filter((i) => !sides.theirs.has(i.id) && touched(sides.dm, i))) {
    list.push(m);
    if (!sides.dm.added.includes(m)) clashes.push({ collection: name, id: m.id });
  }
  return { list, clashes };
}

/** A line stays only while both its ends are on open canvas or on a thing that's still there. */
const endHolds = (end: Board['connectors'][number]['from'], there: Set<string>) =>
  !('item' in end) || there.has(end.item);

export function mergeBoards(base: Board, mine: Board, theirs: Board, { keepMine = false }: MergeOptions = {}): Merged {
  const clashes: Clash[] = [];
  const board: Record<string, unknown> = {};
  for (const name of COLLECTIONS) {
    const lists = [base, mine, theirs].map((b) => (b as unknown as Record<string, unknown>)[name]);
    if (lists.every((l) => l === undefined)) continue;
    const out = mergedList(name, listOf(base, name), listOf(mine, name), listOf(theirs, name), keepMine);
    board[name] = out.list;
    clashes.push(...out.clashes);
  }
  const merged = board as unknown as Board;
  const there = new Set(
    COLLECTIONS.filter((n) => n !== 'connectors').flatMap((n) => listOf(merged, n).map((i) => i.id)),
  );
  merged.connectors = merged.connectors.filter((c) => endHolds(c.from, there) && endHolds(c.to, there));
  return { board: merged, clashes };
}
