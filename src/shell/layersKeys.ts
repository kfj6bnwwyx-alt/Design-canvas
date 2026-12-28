// What a key does in the outline while its Layers tab shows. Nothing typed or deleted there is the board's: a letter
// goes to the filter and ⌫ deletes nothing.

import type { TreeRow } from '../shared/elementTree.ts';
import { isTypedCharacter } from './outlineKeys.ts';
import { type TreeStep, treeKeyStep } from './treeState.ts';

export type LayersKeyStep =
  | TreeStep
  /** Nothing to do, and not the board's either. */
  | { kind: 'keep' }
  /** A button's own key: the browser presses it, and the board doesn't hear of it. */
  | { kind: 'press' }
  | { kind: 'into-tree' };

export interface LayersKey {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** Where the key was pressed: the filter, the tree, or a button or the grabber of the panel. */
export type LayersPlace = 'field' | 'tree' | 'other';

const NONE: LayersKeyStep = { kind: 'none' };
const KEEP: LayersKeyStep = { kind: 'keep' };

function inTree(e: LayersKey, rows: readonly TreeRow[], cursor: string | null): LayersKeyStep {
  const step = treeKeyStep(e.key, isTypedCharacter(e), rows, cursor);
  return step.kind === 'none' && e.key !== 'Tab' ? KEEP : step;
}

/**
 * Where a letter typed on a button belongs: the filter; with none (no screen, the app down), the board, so `O` still
 * closes the panel; or nowhere, when the filter went as it was typed in (heldLetters.ts).
 */
export type Letters = 'filter' | 'board' | 'held';

const LETTER: Record<Letters, LayersKeyStep> = { filter: { kind: 'to-filter' }, board: NONE, held: KEEP };

function onButton(e: LayersKey, letters: Letters): LayersKeyStep {
  if (e.key === 'Enter' || e.key === ' ') return { kind: 'press' };
  if (isTypedCharacter(e)) return LETTER[letters];
  return e.key === 'Backspace' || e.key === 'Delete' ? KEEP : NONE;
}

export function layersKeyStep(
  e: LayersKey,
  place: LayersPlace,
  rows: readonly TreeRow[],
  cursor: string | null,
  letters: Letters = 'filter',
): LayersKeyStep {
  // ⌘ and Ctrl combinations stay the board's, as zooming does from anywhere.
  if (e.metaKey || e.ctrlKey || e.altKey) return NONE;
  if (e.key === 'Escape') return { kind: 'close' };
  if (place === 'field') return e.key === 'ArrowDown' ? { kind: 'into-tree' } : NONE;
  return place === 'tree' ? inTree(e, rows, cursor) : onButton(e, letters);
}

/** The row the tree's keys are on: the reader's cursor, else what's selected, else the first. */
export function cursorIn(rows: readonly TreeRow[], cursor: string | null, selected: string | null): string | null {
  const has = (id: string | null) => id !== null && rows.some((r) => r.id === id);
  if (has(cursor)) return cursor;
  return has(selected) ? selected : (rows[0]?.id ?? null);
}
