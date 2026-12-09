import { type PointerEvent, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { isTyping } from '../shared/input.ts';
import { type Board, type CanvasItem, clampDocWidth, clampFrameHeight, type Doc, type FrameModel } from './board.ts';
import { pastSlop, viewMoved } from './clickSlop.ts';
import { type ClientPoint, dragDelta } from './dragPoint.ts';
import { type Change, itemDrag } from './itemDrag.ts';
import { trackPointer } from './pointerDrag.ts';
import { useLatest } from './useLatest.ts';
import type { View } from './viewport.ts';

interface Options {
  /** The board as drawn, which a moved thing is drawn on until it's let go. */
  board: Board;
  /** The board's pan and zoom, which a wheel can change mid-drag. */
  view: View;
  /** The board's page, where world px are counted from. */
  viewport: RefObject<HTMLElement | null>;
  /** Space or the hand tool is on: drags pan, even over things. */
  canPan: boolean;
  onSelect: (item: CanvasItem) => void;
  onMove: (item: CanvasItem, x: number, y: number, alone?: boolean) => void;
  onFrameHeight: (id: string, height: number) => void;
  onDocWidth: (id: string, width: number) => void;
}

/** Pressing a thing on the board selects it, and dragging follows the pointer in world px. */
export function useItemDrag({ board, view, viewport, canPan, onSelect, onMove, onFrameHeight, onDocWidth }: Options) {
  const [moving, setMoving] = useState(false);
  const latestBoard = useLatest(board);
  const held = useRef(0);
  const latestView = useLatest(view);
  // Each drag under way, to follow the board when a wheel pans or zooms it under a still pointer.
  const following = useRef(new Set<() => void>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: run on each pan or zoom, which the drags read themselves
  useLayoutEffect(() => {
    for (const follow of following.current) follow();
  }, [view.x, view.y, view.z]);

  /** How far the pointer has gone on the board since `start`, under the view now. */
  const deltaFrom = (start: { at: ClientPoint; view: View }, at: ClientPoint) => {
    const r = viewport.current?.getBoundingClientRect();
    return dragDelta(start, { at, view: latestView.current }, { left: r?.left ?? 0, top: r?.top ?? 0 });
  };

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
    const start = { at: { x: e.clientX, y: e.clientY }, view: latestView.current };
    let last: Change | null = null;
    let pointer: ClientPoint | null = null;
    // A press is a drag from the start, one Esc or undo cancels, but a pending one until the pointer goes past the click
    // slop (clickSlop.ts) or the board is panned or zoomed under it: a press that wobbles is a click, with nothing
    // moved and no step to undo. From then it follows the press, so nothing jumps.
    let pending = true;
    const follow = () => {
      if (pending && !viewMoved(start.view, latestView.current)) return;
      if (pending) {
        pending = false;
        setMoving(true);
      }
      const d = deltaFrom(start, pointer ?? start.at);
      last = changeAt(d.x, d.y);
      itemDrag.change(latestBoard.current, key, last);
    };
    // `moving` keeps the shield up, and the pages take no clicks until it goes.
    const letGo = () => {
      following.current.delete(follow);
      held.current--;
      if (held.current === 0) setMoving(false);
    };
    held.current++;
    following.current.add(follow);
    const key = itemDrag.begin(() => {
      stop();
      letGo();
    });
    const stop = trackPointer(
      e,
      (ev) => {
        pointer = { x: ev.clientX, y: ev.clientY };
        if (pending && !pastSlop(start.at, pointer)) return;
        pending = false;
        setMoving(true);
        follow();
      },
      () => {
        letGo();
        // Undo from here on is undo, not a drag cancelled, though it's drawn where it was let go for a frame more.
        itemDrag.release(key);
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
