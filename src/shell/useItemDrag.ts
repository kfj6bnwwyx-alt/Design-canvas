import { type PointerEvent, useRef, useState } from 'react';
import { isTyping } from '../shared/input.ts';
import { type Board, type CanvasItem, clampDocWidth, clampFrameHeight, type Doc, type FrameModel } from './board.ts';
import { type Change, itemDrag } from './itemDrag.ts';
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
  const held = useRef(0);

  /**
   * Follow the pointer, drawing `changeAt` where it's dragged (itemDrag.ts), and `commit` what it was let go at: the
   * one change to the board. Undo or Esc mid-drag cancels it, with nothing committed.
   */
  const startDrag = (
    e: PointerEvent<HTMLElement>,
    item: CanvasItem,
    changeAt: (dx: number, dy: number) => Change,
    commit: (last: Change) => void,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelect(item);
    const start = { x: e.clientX, y: e.clientY };
    let last: Change | null = null;
    // `moving` keeps the shield up, and the pages take no clicks until it goes.
    const letGo = () => {
      held.current--;
      if (held.current === 0) setMoving(false);
    };
    held.current++;
    const key = itemDrag.begin(() => {
      stop();
      letGo();
    });
    const stop = trackPointer(
      e,
      (ev) => {
        setMoving(true);
        last = changeAt((ev.clientX - start.x) / zoom, (ev.clientY - start.y) / zoom);
        itemDrag.change(latestBoard.current, key, last);
      },
      () => {
        letGo();
        if (last) commit(last);
        // The board has it there by the next frame; drawn there in the meantime, so it doesn't jump back.
        requestAnimationFrame(() => itemDrag.end(key));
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
      startDrag(
        e,
        item,
        (dx, dy) => ({ item, x: origin.x + dx, y: origin.y + dy, alone }),
        (last) => {
          if (!('size' in last)) onMove(item, last.x, last.y, alone);
        },
      );
    },
    /** Drag a screen's bottom edge: its height follows. */
    dragHeight: (e: PointerEvent<HTMLElement>, frame: FrameModel, height: number) => {
      if (e.button !== 0 || canPan) return;
      const item = { kind: 'frame' as const, id: frame.id };
      startDrag(
        e,
        item,
        (_dx, dy) => ({ item, size: clampFrameHeight(height + dy) }),
        (last) => {
          if ('size' in last) onFrameHeight(frame.id, last.size);
        },
      );
    },
    /** Drag a document card's right edge: its width follows, within limits. */
    dragWidth: (e: PointerEvent<HTMLElement>, doc: Doc) => {
      if (e.button !== 0 || canPan) return;
      const item = { kind: 'doc' as const, id: doc.id };
      startDrag(
        e,
        item,
        (dx) => ({ item, size: clampDocWidth(doc.width + dx) }),
        (last) => {
          if ('size' in last) onDocWidth(doc.id, last.size);
        },
      );
    },
  };
}
