// A board file a `git merge` or `git pull` left with conflict markers, read as the boards on its sides (SPEC.md "Saved
// board"): the text that is the same on both sides plus each side's part of every conflict. When both read as boards,
// the canvas can offer to merge them, which beats keeping the marked file aside and starting from the last board.

import { isObject } from '../src/shared/guards.ts';
import type { Board } from '../src/shell/board.ts';
import { BOARD_VERSION, parseBoard } from '../src/shell/boardParse.ts';
import { resolveMerge } from '../src/shell/resolveMerge.ts';
import { isReadableBoard } from './boardOutside.ts';

/** The text of each side of a file with conflict markers; `base` only when git was set to show it (`diff3`, `zdiff3`). */
export interface Sides {
  ours: string;
  theirs: string;
  base: string | null;
}

/** A side's name as its marker says it (`HEAD`, a branch), shortened: it is shown to the person as it is. */
const labelOf = (line: string): string =>
  line
    .slice(7)
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, 60);

/** The names on the first hunk's markers: the top side's, which a merge keeps, then the other's. */
export function sideNames(text: string): [string, string] {
  const lines = text.split(/\r?\n/);
  const first = lines.find((line) => marker(line, '<'));
  const second = lines.find((line) => marker(line, '>'));
  return [first ? labelOf(first) : '', second ? labelOf(second) : ''];
}

type Part = 'common' | 'ours' | 'base' | 'theirs';

/** A marker line: seven of its character, then nothing or a space and a label. Git writes them at the start of a line. */
const marker = (line: string, mark: string): boolean => {
  const text = line.replace(/\r?\n$/, '');
  return text === mark.repeat(7) || text.startsWith(`${mark.repeat(7)} `);
};

/** The part of the file a marker starts, or null for a line that is no marker. */
function startsPart(line: string, part: Part): Part | null {
  if (marker(line, '<')) return part === 'common' ? 'ours' : null;
  if (marker(line, '|')) return part === 'ours' ? 'base' : null;
  if (marker(line, '=')) return part === 'ours' || part === 'base' ? 'theirs' : null;
  if (marker(line, '>')) return part === 'theirs' ? 'common' : null;
  return null;
}

/** Whether a line looks like a marker the file is out of order about (one where none can be). */
const strayMarker = (line: string): boolean => ['<', '|', '=', '>'].some((m) => marker(line, m));

/** What has been read of a file so far: where in a hunk it is, and the text of each side. */
interface Read {
  part: Part;
  hunks: number;
  withBase: boolean;
  out: Record<'ours' | 'theirs' | 'base', string[]>;
}

/** Take one line. False when it is a marker git wouldn't write there. */
function take(read: Read, line: string): boolean {
  const next = startsPart(line, read.part);
  if (next) {
    if (next === 'ours') read.hunks++;
    if (next === 'base') read.withBase = true;
    read.part = next;
    return true;
  }
  if (read.part === 'common') {
    for (const side of Object.values(read.out)) side.push(line);
    return true;
  }
  if (strayMarker(line)) return false;
  read.out[read.part].push(line);
  return true;
}

/**
 * Both sides of a file with conflict markers, or null when it has none, or they aren't in the order git writes them
 * (a hunk begun and never finished, a marker out of place): then it isn't something to read both sides out of.
 */
export function conflictSides(text: string): Sides | null {
  const read: Read = { part: 'common', hunks: 0, withBase: false, out: { ours: [], theirs: [], base: [] } };
  for (const line of text.split(/(?<=\n)/)) if (!take(read, line)) return null;
  if (read.part !== 'common' || read.hunks === 0) return null;
  const { ours, theirs, base } = read.out;
  return { ours: ours.join(''), theirs: theirs.join(''), base: read.withBase ? base.join('') : null };
}

/** The board a side's text says, or null when it isn't JSON or isn't a board this canvas reads. */
function boardIn(text: string): Board | null {
  try {
    const data: unknown = JSON.parse(text);
    return isReadableBoard(data) ? parseBoard(data) : null;
  } catch {
    return null;
  }
}

/** The boards on both sides, and the one they started from when git wrote it; null unless both sides are boards. */
export function boardSides(text: string): { ours: Board; theirs: Board; base: Board | null } | null {
  const sides = conflictSides(text);
  if (!sides) return null;
  const [ours, theirs] = [boardIn(sides.ours), boardIn(sides.theirs)];
  if (!ours || !theirs) return null;
  return { ours, theirs, base: sides.base === null ? null : boardIn(sides.base) };
}

/** What a canvas with no board yet starts a merge from: nothing, so what both sides hold is added and clashes go to ours. */
const NOTHING: Board = { frames: [], notes: [], connectors: [] };

/**
 * One board out of the two sides of a marked file, as a file: from the board git says they started from, else from
 * `last`, the last board this canvas had, else from nothing. Where both sides changed the same thing, ours is kept.
 * Null when the file isn't two boards, or the two together are past what a board holds.
 */
export function mergedFromMarkers(text: string, last: unknown): Record<string, unknown> | null {
  const sides = boardSides(text);
  if (!sides) return null;
  const earlier = sides.base ?? (isObject(last) ? parseBoard(last) : null) ?? NOTHING;
  const out = resolveMerge(earlier, sides.ours, sides.theirs, true);
  return out.kind === 'merged' ? { version: BOARD_VERSION, ...out.board } : null;
}
