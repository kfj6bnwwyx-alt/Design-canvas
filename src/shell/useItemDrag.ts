import { type PointerEvent, useState } from 'react';
import { isTyping } from '../shared/input.ts';
import { type Board, type CanvasItem, clampDocWidth, type Doc, type FrameModel } from './board.ts';
import { itemDrag, type Moving } from './itemDrag.ts';
import { trackPointer } from './pointerDrag.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  /** The board as drawn, which a moved thing is drawn on until it's let go. */
  board: Board;
  /** World px per screen px. */
  zoom: number;
  /** Space or the hand tool is on: drags pan, even over things. */
  canPan: boolean;
  onSelect: (item: CanvasItem) => void;
  onMove: (item: CanvasItem, x: number, y: number, alone?: boolean) => void;
  onFrameHeight: (id: string, height: number) => void;
  onDocWidth: (id: string, width: number) => void;
}

/** Pressing a thing on the board selects it, and dragging follows the pointer in world px. */
export function useItemDrag({ board, zoom, canPan, onSelect, onMove, onFrameHeight, onDocWidth }: Options) {
  const [moving, setMoving] = useState(false);
  const latestBoard = useLatest(board);

  const startDrag = (
    e: PointerEvent<HTMLElement>,
    item: CanvasItem,
    follow: (dx: number, dy: number) => void,
    done?: () => void,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelect(item);
    const start = { x: e.clientX, y: e.clientY };
    trackPointer(
      e,
      (ev) => {
        setMoving(true);
        follow((ev.clientX - start.x) / zoom, (ev.clientY - start.y) / zoom);
      },
      // `moving` keeps the shield up, and the pages take no clicks until it goes.
      () => {
        setMoving(false);
        done?.();
      },
    );
  };

  return {
    /** Something's being dragged. */
    moving,
    /** Alt held as the drag starts moves a screen of a size set on its own. */
    dragItem: (e: PointerEvent<HTMLElement>, item: CanvasItem, origin: { x: number; y: number }) => {
      if (e.button !== 0 || canPan || isTyping(e.target)) return;
      const alone = e.altKey;
      // Drawn where it's dragged, and put there on the board once, when it's let go.
      let last: Moving | null = null;
      startDrag(
        e,
        item,
        (dx, dy) => {
          last = { item, x: origin.x + dx, y: origin.y + dy, alone };
          itemDrag.move(latestBoard.current, last);
        },
        () => {
          if (last) onMove(item, last.x, last.y, alone);
          // The board has it there by the next frame; drawn there in the meantime, so it doesn't jump back.
          requestAnimationFrame(() => itemDrag.end());
        },
      );
    },
    /** Drag a screen's bottom edge: its height follows. */
    dragHeight: (e: PointerEvent<HTMLElement>, frame: FrameModel, height: number) => {
      if (e.button !== 0 || canPan) return;
      startDrag(e, { kind: 'frame', id: frame.id }, (_dx, dy) => onFrameHeight(frame.id, height + dy));
    },
    /** Drag a document card's right edge: its width follows, within limits. */
    dragWidth: (e: PointerEvent<HTMLElement>, doc: Doc) => {
      if (e.button !== 0 || canPan) return;
      startDrag(e, { kind: 'doc', id: doc.id }, (dx) => onDocWidth(doc.id, clampDocWidth(doc.width + dx)));
    },
  };
}
