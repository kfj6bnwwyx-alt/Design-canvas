import { type ReactNode, useEffect } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { FrameEvents } from './FrameView.tsx';
import { PartBoundary } from './PartBoundary.tsx';
import { dragStyle, useDragPlace, useDragSize } from './useItemDragView.ts';

interface ScreenProps {
  frame: FrameModel;
  width: number;
  height: number;
  selected: boolean;
  events: FrameEvents;
}

/**
 * One screen that can't be drawn says so at its own place and size, and leaves the rest of the board. It can still be
 * picked, moved, right-clicked and deleted, and is drawn again as soon as the screen changes. Only the one screen goes
 * in a boundary, never with anything else: one that falls or is drawn again loads its page again. While nothing fails it
 * adds nothing to the page and keeps what it holds, so the frame stays the one it was (e2e/frameLoads.spec.ts).
 */
export function ScreenBoundary({ children, ...screen }: ScreenProps & { children: ReactNode }) {
  return (
    <PartBoundary name="Screen" resetKey={screen.frame} wrap={(words) => <FailedScreen {...screen} words={words} />}>
      {children}
    </PartBoundary>
  );
}

function FailedScreen({ frame, width, height, selected, events, words }: ScreenProps & { words: ReactNode }) {
  const { id } = frame;
  const dragged = dragStyle(useDragPlace(id), frame.x, frame.y);
  const tall = useDragSize(id) ?? height;
  // Its page went with it: nothing more is to be told to it, or taken as said by it.
  useEffect(() => events.onPageGone(id), [id, events]);
  return (
    <div
      data-canvas-item={`frame:${id}`}
      className={`device is-failed${selected ? ' is-selected' : ''}`}
      style={{ left: frame.x, top: frame.y, width, height: tall, ...dragged }}
      onPointerDown={(e) => events.onLabelPointerDown(e, frame)}
    >
      <div className="part-on-screen">{words}</div>
    </div>
  );
}

/** The same for a screen's edge, which is drawn beside it: said where the edge was. */
export function EdgeBoundary({
  frame,
  height,
  children,
}: Pick<ScreenProps, 'frame' | 'height'> & { children: ReactNode }) {
  const atTheEdge = (words: ReactNode) => (
    <div
      className="device-edge"
      data-canvas-edge={`frame:${frame.id}`}
      style={{ left: frame.x, top: frame.y + height }}
    >
      <div className="part-on-screen">{words}</div>
    </div>
  );
  return (
    <PartBoundary name="The screen’s edge" resetKey={frame} wrap={atTheEdge}>
      {children}
    </PartBoundary>
  );
}
