import { useMemo, useState } from 'react';
import type { Doc } from '../model/board.ts';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { type OutlineEntry, outlineOf } from '../shell/outline.ts';
import { OUTLINE_INSET, viewForEntry } from '../shell/outlineFly.ts';
import type { CameraApi } from '../shell/useCamera.ts';

/**
 * The outline of a published board, read-only. Nothing is selected on the board here, so the list marks the entry
 * last picked. Picking flies to the item, and opens a document that was published.
 */
export function useViewerOutline(
  published: PublishedBoard,
  camera: Pick<CameraApi, 'fitting' | 'animateTo'>,
  openDoc: (card: Doc) => void,
) {
  const [open, setOpen] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const { board, docs } = published;
  const entries = useMemo(() => outlineOf(board, docs), [board, docs]);

  const pick = (entry: OutlineEntry) => {
    setPickedId(entry.id);
    const to = viewForEntry(entry, board, {}, (box) => camera.fitting(box, 1, 64), OUTLINE_INSET);
    if (to) camera.animateTo(to);
    const card = entry.kind === 'doc' ? board.docs?.find((d) => d.id === entry.id) : undefined;
    if (card && docs[card.slug]) openDoc(card);
  };

  return { open, setOpen, entries, pickedId, pick, mark: setPickedId };
}
