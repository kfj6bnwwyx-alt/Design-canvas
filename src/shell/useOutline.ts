import { useMemo } from 'react';
import type { Board } from '../model/board.ts';
import type { Size } from '../model/viewport.ts';
import type { Layers } from './layers.ts';
import { entryIdOf, itemOf, type OutlineDocs, type OutlineEntry, outlineOf } from './outline.ts';
import { viewForEntry } from './outlineFly.ts';
import type { Selection } from './selection.ts';
import type { CameraApi } from './useCamera.ts';

/** The layer an entry is on, when it can be hidden: picking something hidden shows it, since the board has to draw it. */
const LAYER_OF: Partial<Record<OutlineEntry['kind'], keyof Layers>> = { note: 'notes', doc: 'docs' };

export interface OutlineApi {
  entries: OutlineEntry[];
  selectedId: string | null;
  /** Selects the entry's item and flies the board to it. */
  pick: (entry: OutlineEntry) => void;
}

interface Options {
  board: Board | null;
  docs: OutlineDocs;
  sizes: Record<string, Size>;
  camera: Pick<CameraApi, 'fitting' | 'animateTo'>;
  selection: Selection | null;
  selectItem: (item: ReturnType<typeof itemOf>) => void;
  show: (layer: keyof Layers) => void;
}

/** The list of what's on the board, and what picking an entry does: the board's own selection and camera. */
export function useOutline({ board, docs, sizes, camera, selection, selectItem, show }: Options): OutlineApi {
  const entries = useMemo(() => (board ? outlineOf(board, docs) : []), [board, docs]);

  const pick = (entry: OutlineEntry) => {
    const layer = LAYER_OF[entry.kind];
    if (layer) show(layer);
    selectItem(itemOf(entry));
    // Nothing floats over the board's left edge: the whole stage is there to fit it in.
    const to = board && viewForEntry(entry, board, sizes, (box) => camera.fitting(box, 1, 64), 0);
    if (to) camera.animateTo(to);
  };

  return { entries, selectedId: entryIdOf(selection), pick };
}
