// The steps of a board: its screens in the outline's reading order, for going through them one at a time. Shared by the
// shell and the published viewer, so it knows nothing of either's state.

import type { OutlineEntry } from './outline.ts';

export interface Step {
  /** The screen's id. */
  id: string;
  label: string;
  detail?: string;
  /** The heading the screen is under, if any. */
  group: string | null;
}

/** The screens and drafts of the outline, in its order, each under the last heading before it. */
export function stepsOf(entries: readonly OutlineEntry[]): Step[] {
  const steps: Step[] = [];
  let group: string | null = null;
  for (const { kind, id, label, detail } of entries) {
    if (kind === 'heading') group = label;
    if (kind === 'screen' || kind === 'draft') steps.push({ id, label, ...(detail && { detail }), group });
  }
  return steps;
}

const indexOf = (steps: readonly Step[], id: string | null): number => steps.findIndex((s) => s.id === id);

/** Where to begin: the selected screen if it's a step, else the first, else nowhere. */
export function startAt(steps: readonly Step[], selectedId: string | null): string | null {
  return steps[indexOf(steps, selectedId)]?.id ?? steps[0]?.id ?? null;
}

/** The id `by` places on, stopping at the ends. An id that isn't a step is left as it is. */
export function stepBy(steps: readonly Step[], id: string, by: 1 | -1): string {
  const at = indexOf(steps, id);
  if (at < 0) return id;
  return steps[at + by]?.id ?? id;
}

/** The step to show: `id` if it's there, else the one now at `lastIndex` (or the last), else null. */
export function stillAt(steps: readonly Step[], id: string, lastIndex: number): string | null {
  if (indexOf(steps, id) >= 0) return id;
  return steps[Math.min(lastIndex, steps.length - 1)]?.id ?? null;
}

/** `stillAt`, with where that screen is now: the last place found stays when there is nothing to show. */
export function settleStep(
  steps: readonly Step[],
  id: string,
  lastIndex: number,
): { id: string | null; index: number } {
  const next = stillAt(steps, id, lastIndex);
  const at = indexOf(steps, next);
  return { id: next, index: at < 0 ? lastIndex : at };
}
