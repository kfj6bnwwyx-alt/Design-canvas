import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Board } from './board.ts';
import type { Size } from './camera.ts';
import type { Layers } from './layers.ts';
import { entryIdOf, itemOf, type OutlineDocs, type OutlineEntry, outlineOf } from './outline.ts';
import { panClearOfOutline, screenBoxes, viewForEntry } from './outlineFly.ts';
import { focusOutlineToggle } from './outlineKeys.ts';
import type { Selection } from './selection.ts';
import type { CameraApi } from './useCamera.ts';
import { useLatest } from './useLatest.ts';

/** The layer an entry is on, when it can be hidden: picking something hidden shows it, since the board has to draw it. */
const LAYER_OF: Partial<Record<OutlineEntry['kind'], keyof Layers>> = { note: 'notes', doc: 'docs' };

export interface OutlineApi {
  open: boolean;
  toggle: () => void;
  /** Closes it and puts focus back on the button that opened it. */
  close: () => void;
  entries: OutlineEntry[];
  selectedId: string | null;
  /** Selects the entry's item and flies the board to it. */
  pick: (entry: OutlineEntry) => void;
}

interface Options {
  board: Board | null;
  docs: OutlineDocs;
  sizes: Record<string, Size>;
  camera: Pick<CameraApi, 'fitting' | 'animateTo' | 'getView'>;
  selection: Selection | null;
  selectItem: (item: ReturnType<typeof itemOf>) => void;
  show: (layer: keyof Layers) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}

/** The outline of the board, and what picking an entry does: the board's own selection and camera. */
export function useOutline({
  board,
  docs,
  sizes,
  camera,
  selection,
  selectItem,
  show,
  open,
  setOpen,
}: Options): OutlineApi {
  const latest = useLatest({ board, sizes, camera });
  const wasOpen = useRef(open);
  // Opening it moves the board clear of it once; after that the person's own pan is left alone.
  useEffect(() => {
    if (open && !wasOpen.current) {
      const { board: now, sizes: sized, camera: cam } = latest.current;
      const to = now && panClearOfOutline(cam.getView(), screenBoxes(now, sized));
      if (to) cam.animateTo(to);
    }
    wasOpen.current = open;
  }, [open, latest]);

  const entries = useMemo(() => (board ? outlineOf(board, docs) : []), [board, docs]);

  const pick = (entry: OutlineEntry) => {
    const layer = LAYER_OF[entry.kind];
    if (layer) show(layer);
    selectItem(itemOf(entry));
    const to = board && viewForEntry(entry, board, sizes, (box) => camera.fitting(box, 1, 64));
    if (to) camera.animateTo(to);
  };

  const close = useCallback(() => {
    setOpen(false);
    focusOutlineToggle();
  }, [setOpen]);

  return { open, toggle: () => setOpen(!open), close, entries, selectedId: entryIdOf(selection), pick };
}
