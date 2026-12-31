// The first row of a board item's right-click menu: what the menu is for, so what Delete removes is never a guess. A
// screen's menu can open on a page while an element stays selected, and nothing else says which it is.

import { type Board, type CanvasItem, deviceOf, type FrameModel } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import type { OutlineDocs } from './outline.ts';

const screenTitle = (frame: FrameModel): string => {
  const draft = draftSlug(frame.path);
  if (draft) return `Draft · ${frame.variant?.name || frame.name?.trim() || draft}`;
  return `Screen · ${deviceOf(frame).name} ${frame.path}`;
};

/** What a menu for `item` is for, or null when the item is gone from the board. */
export function menuTitle(item: CanvasItem, board: Board, docs: OutlineDocs = {}): string | null {
  if (item.kind === 'connector') return board.connectors.some((c) => c.id === item.id) ? 'Line' : null;
  if (item.kind === 'note') return board.notes.some((n) => n.id === item.id) ? 'Note' : null;
  if (item.kind === 'heading') {
    const heading = board.headings?.find((h) => h.id === item.id);
    return heading ? `Heading · ${heading.text}` : null;
  }
  if (item.kind === 'frame') {
    const frame = board.frames.find((f) => f.id === item.id);
    return frame ? screenTitle(frame) : null;
  }
  const doc = board.docs?.find((d) => d.id === item.id);
  return doc ? docs[doc.slug]?.title.trim() || doc.slug : null;
}
