import { type PointerEvent, useState } from 'react';
import { isTyping } from '../shared/input.ts';
import type { CanvasItem, FrameModel } from './board.ts';
import { trackPointer } from './pointerDrag.ts';

interface Options {
  /** World px per screen px. */
  zoom: number;
  /** Space or the hand tool is on: drags pan, even over things. */
  canPan: boolean;
  onSelect: (item: CanvasItem) => void;
  onMove: (item: CanvasItem, x: number, y: number) => void;
  onFrameHeight: (id: string, height: number) => void;
}

/** Pressing a thing on the board selects it, and dragging follows the pointer in world px. */
export function useItemDrag({ zoom, canPan, onSelect, onMove, onFrameHeight }: Options) {
  const [moving, setMoving] = useState(false);

  const startDrag = (e: PointerEvent<HTMLElement>, item: CanvasItem, follow: (dx: number, dy: number) => void) => {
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
      () => setMoving(false),
    );
  };

  return {
    /** Something's being dragged. */
    moving,
    dragItem: (e: PointerEvent<HTMLElement>, item: CanvasItem, origin: { x: number; y: number }) => {
      if (e.button !== 0 || canPan || isTyping(e.target)) return;
      startDrag(e, item, (dx, dy) => onMove(item, origin.x + dx, origin.y + dy));
    },
    /** Drag a screen's bottom edge: its height follows. */
    dragHeight: (e: PointerEvent<HTMLElement>, frame: FrameModel, height: number) => {
      if (e.button !== 0 || canPan) return;
      startDrag(e, { kind: 'frame', id: frame.id }, (_dx, dy) => onFrameHeight(frame.id, height + dy));
    },
  };
}
