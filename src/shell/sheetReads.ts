// What each screen's page last said of its component sheet's cells (src/inspector/sheetCells.ts). View state only, and
// a page's own word: it is shown as text, about its own screen.

import type { SheetRead } from '../shared/componentSheet.ts';

export function sheetReadsStore() {
  const reads = new Map<string, SheetRead>();
  const listeners = new Set<() => void>();
  return {
    of: (frameId: string): SheetRead | null => reads.get(frameId) ?? null,
    /** Null as another page loads there. */
    set: (frameId: string, read: SheetRead | null): void => {
      if (read) reads.set(frameId, read);
      else if (!reads.delete(frameId)) return;
      for (const heard of listeners) heard();
    },
    subscribe: (heard: () => void) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
  };
}

/** The shell's own. */
export const sheetReads = sheetReadsStore();

/** How many show, once every cell has said. */
export function showText(read: SheetRead | null): string | null {
  if (!read) return null;
  if (!read.cells) return 'Its page has opened with nothing on it.';
  return read.waiting ? 'Drawing…' : `${read.shown} of ${read.cells} show`;
}
