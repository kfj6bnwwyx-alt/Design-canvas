// What each kind of drag on the board draws while the pointer moves and commits when it's let go. useItemDrag.ts follows
// the pointer; these say what it follows it to.

import { type CanvasItem, clampDocWidth, clampFrameHeight, type Doc, type FrameModel } from '../model/board.ts';
import type { Change } from './itemDrag.ts';

/** One kind of drag: what to draw at a pointer distance from where it began, and the one change made on release. */
export interface DragKind {
  item: CanvasItem;
  changeAt: (dx: number, dy: number) => Change;
  commit: (last: Change) => void;
}

/** Moving a thing from `origin`; Alt (`alone`) moves a screen of a size set on its own. A resize is none of its business. */
export function moveDrag(
  item: CanvasItem,
  origin: { x: number; y: number },
  alone: boolean,
  onMove: (item: CanvasItem, x: number, y: number, alone?: boolean) => void,
): DragKind {
  return {
    item,
    changeAt: (dx, dy) => ({ item, x: origin.x + dx, y: origin.y + dy, alone }),
    commit: (last) => {
      if (!('size' in last)) onMove(item, last.x, last.y, alone);
    },
  };
}

/** Dragging a screen's bottom edge: its height follows the pointer's way down. */
export function heightDrag(
  frame: Pick<FrameModel, 'id'>,
  height: number,
  onFrameHeight: (id: string, height: number) => void,
): DragKind {
  const item = { kind: 'frame' as const, id: frame.id };
  return {
    item,
    changeAt: (_dx, dy) => ({ item, size: clampFrameHeight(height + dy) }),
    commit: (last) => {
      if ('size' in last) onFrameHeight(frame.id, last.size);
    },
  };
}

/** Dragging a document card's right edge: its width follows the pointer's way across, within limits. */
export function widthDrag(doc: Pick<Doc, 'id' | 'width'>, onDocWidth: (id: string, width: number) => void): DragKind {
  const item = { kind: 'doc' as const, id: doc.id };
  return {
    item,
    changeAt: (dx) => ({ item, size: clampDocWidth(doc.width + dx) }),
    commit: (last) => {
      if ('size' in last) onDocWidth(doc.id, last.size);
    },
  };
}
