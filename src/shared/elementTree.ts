// The element tree (the Layers tab): one screen's elements as rows, already in order. The page's inspector reads them
// (src/inspector/elementTree.ts) for the ids the board has open. What a page answers is untrusted, so it is checked here.

import { isObject, str } from './guards.ts';

export const MAX_TREE_ROWS = 1000;
export const MAX_TREE_CHILDREN = 200;
export const MAX_TREE_LOOKED = 5000;
export const MAX_TREE_MATCHES = 200;
export const MAX_TREE_OPEN = 500;
export const MAX_TREE_QUERY = 100;
export const MAX_TREE_NAME = 80;
/** Far longer than any id the registry gives. */
const MAX_TREE_ID = 100;

const TREE_KINDS = ['box', 'text', 'image', 'drawing', 'control', 'frame'] as const;

export type TreeKind = (typeof TREE_KINDS)[number];

export interface TreeRow {
  id: string;
  /** From 0. Every match of a filter is 0. */
  depth: number;
  kind: TreeKind;
  name: string;
  /** `div.card`, where the name says something else. */
  tag?: string;
  /** null: nothing in it to open. */
  open: boolean | null;
  hidden?: true;
  /** Children of this row past MAX_TREE_CHILDREN. */
  more?: number;
}

export interface TreeAsk {
  open: string[];
  /** Open what is above this element, and never fold it or cut it off. */
  reveal?: string;
  /** The selected element: never folded or cut off where its parents are open, but opens nothing. `reveal` does this too. */
  keep?: string;
  query?: string;
}

export interface TreeAnswer {
  rows: TreeRow[];
  /** Rows, or matches, past the limit; at least this many. */
  omitted: number;
  /** A filter that looked at MAX_TREE_LOOKED elements and went no further. */
  stopped?: true;
}

const whole = (v: unknown, from: number): v is number => Number.isSafeInteger(v) && (v as number) >= from;

/** A row's depth is under the number of rows: each level above it is a row too. */
const isPlace = (row: Record<string, unknown>): boolean =>
  str(row.id, MAX_TREE_ID) &&
  whole(row.depth, 0) &&
  row.depth < MAX_TREE_ROWS &&
  (row.open === null || typeof row.open === 'boolean');

const isLook = (row: Record<string, unknown>): boolean =>
  (TREE_KINDS as readonly unknown[]).includes(row.kind) &&
  str(row.name, MAX_TREE_NAME) &&
  (row.tag === undefined || str(row.tag, MAX_TREE_NAME)) &&
  (row.hidden === undefined || row.hidden === true) &&
  (row.more === undefined || whole(row.more, 1));

const isRow = (v: unknown): v is TreeRow => isObject(v) && isPlace(v) && isLook(v);

export function isTreeAnswer(v: unknown): v is TreeAnswer {
  if (!isObject(v) || !whole(v.omitted, 0)) return false;
  if (v.stopped !== undefined && v.stopped !== true) return false;
  return Array.isArray(v.rows) && v.rows.length <= MAX_TREE_ROWS && v.rows.every(isRow) && apart(v.rows);
}

/** Whether no two rows have one id: the board keys its rows, open set and cursor by it. */
const apart = (rows: readonly TreeRow[]): boolean => new Set(rows.map((r) => r.id)).size === rows.length;
