import type { Board, Connector } from '../shell/board.ts';
import { arrowHead, connectorRoute, middleOf, roundedPath } from '../shell/connectorRoute.ts';
import { connectorLine } from '../shell/connectors.ts';
import type { Heights } from '../shell/shapes.ts';

const ARROW = 11;

function Line({
  connector: c,
  board,
  heights,
  z,
}: {
  connector: Connector;
  board: Board;
  heights: Heights;
  z: number;
}) {
  const line = connectorLine(board, c, {}, heights);
  if (!line) return null;
  const route = connectorRoute(line);
  const middle = middleOf(route);
  const arrow = c.arrow;
  return (
    <g className="connector">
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

/** The board's lines, in world px over the screens and under the notes. Nothing on them can be picked. */
export function ViewerConnectors({ board, heights, z }: { board: Board; heights: Heights; z: number }) {
  return (
    <svg className="connectors" aria-hidden="true">
      {board.connectors.map((c) => (
        <Line key={c.id} connector={c} board={board} heights={heights} z={z} />
      ))}
    </svg>
  );
}
