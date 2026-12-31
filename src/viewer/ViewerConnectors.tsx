import { useSyncExternalStore } from 'react';
import type { PublishedEnd } from '../shared/published.ts';
import type { Board, Connector } from '../shell/board.ts';
import { arrowHead, connectorRoute, middleOf, roundedPath } from '../shell/connectorRoute.ts';
import { connectorLine } from '../shell/connectors.ts';
import type { EndBoxes } from '../shell/lineEnds.ts';
import type { PinRectStore } from '../shell/pins.ts';
import type { Heights } from '../shell/shapes.ts';
import type { Size } from '../shell/viewport.ts';
import { lineBoxes } from './lineBoxes.ts';

const ARROW = 11;
/** A published screen's size is its device's, which `sizeOf` gives with nothing measured. */
const NO_SIZES: Record<string, Size> = {};

function Line({
  connector: c,
  board,
  sizes,
  heights,
  boxes,
  z,
}: {
  connector: Connector;
  board: Board;
  sizes: Record<string, Size>;
  heights: Heights;
  /** The elements its ends are on, where they're known. */
  boxes: EndBoxes;
  z: number;
}) {
  const line = connectorLine(board, c, sizes, heights, boxes);
  if (!line) return null;
  const route = connectorRoute(line);
  const middle = middleOf(route);
  const arrow = c.arrow;
  return (
    <g className="connector" data-connector={c.id}>
      <path d={roundedPath(route)} className={`connector-line${c.dash ? ' is-dashed' : ''}`} />
      {arrow !== 'none' && (
        <polygon className="connector-arrow" points={arrowHead(line.b, route[route.length - 2], ARROW / z)} />
      )}
      {arrow === 'both' && <polygon className="connector-arrow" points={arrowHead(line.a, route[1], ARROW / z)} />}
      {c.label && (
        <text className="connector-label" x={middle.x} y={middle.y}>
          {c.label}
        </text>
      )}
    </g>
  );
}

interface Props {
  board: Board;
  /** Measured heights of the notes and documents' cards, where lines end at their sides. */
  heights: Heights;
  /** Where lines' ends on elements were in the screens' pictures. */
  ends: PublishedEnd[];
  /** Where framed pages see the elements lines end on: followed here, as they scroll. */
  pinRects: PinRectStore;
  z: number;
}

/** The board's lines, in world px over the screens and under the notes and documents. Nothing on them can be picked. */
export function ViewerConnectors({ board, heights, ends, pinRects, z }: Props) {
  const rects = useSyncExternalStore(pinRects.subscribe, pinRects.get);
  return (
    <svg className="connectors" aria-hidden="true">
      {board.connectors.map((c) => (
        <Line
          key={c.id}
          connector={c}
          board={board}
          sizes={NO_SIZES}
          heights={heights}
          boxes={lineBoxes(board, c, ends, rects)}
          z={z}
        />
      ))}
    </svg>
  );
}
