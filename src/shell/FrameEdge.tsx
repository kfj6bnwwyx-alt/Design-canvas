import { memo } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { FrameEvents } from './FrameView.tsx';
import { dragStyle, useDragPlace, useDragSize } from './useItemDragView.ts';

interface FrameEdgeProps {
  frame: FrameModel;
  width: number;
  height: number;
  /** Its screen is drawn over the others (`.is-layered`), and so is its edge, over the screen. */
  layered?: boolean;
  /** Whether the edge can be dragged (not while commenting or drawing lines); it is drawn either way, inert. */
  resizable?: boolean;
  events: FrameEvents;
}

/**
 * A screen's bottom edge, which sets its height. It's drawn beside the screen rather than in it: a screen keeps its
 * painting to itself (`contain: paint`), so nothing in it can rise over the screen drawn after it, and the edge must,
 * where screens overlap. With the Comment or Connector tool it stays, inert (`.is-inert`): the wheel is lost over a
 * screen's page, intermittently, when nothing is drawn after the screen but its edge ring (src/shell/Stage.css).
 */
export const FrameEdge = memo(function FrameEdge({ frame, width, events, resizable = true, ...props }: FrameEdgeProps) {
  const height = useDragSize(frame.id) ?? props.height;
  const dragged = dragStyle(useDragPlace(frame.id), frame.x, frame.y);
  return (
    <div
      className={`device-edge${props.layered ? ' is-layered' : ''}${resizable ? '' : ' is-inert'}`}
      // Its screen's menu on a right-click (contextMenu.ts), though it isn't the screen.
      data-canvas-edge={`frame:${frame.id}`}
      style={{ left: frame.x, top: frame.y + height, width, ...dragged }}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a drag handle; the panel has the same control as a field */}
      <div
        className="device-height"
        title={resizable ? 'Drag to change the height, double-click to fit the page' : undefined}
        onPointerDown={resizable ? (e) => events.onHeightPointerDown(e, frame, height) : undefined}
        onDoubleClick={resizable ? () => events.onFit(frame.id) : undefined}
      />
    </div>
  );
});
