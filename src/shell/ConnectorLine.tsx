import type { PointerEvent } from 'react';
import type { Connector } from '../model/board.ts';
import { arrowHead, connectorRoute, middleOf, roundedPath } from '../model/connectorRoute.ts';
import type { LineEnds } from '../model/connectors.ts';
import type { EndBoxes, EndName } from '../model/lineEnds.ts';
import type { Point } from '../model/shapes.ts';

const ARROW = 11;

/** A line on the board, or one being drawn, which has no id yet. */
export type ShownLine = Connector | (Pick<Connector, 'from' | 'to'> & Partial<Connector>);

export interface LineHandlers {
  onLinePointerDown: (id: string) => (e: PointerEvent<SVGElement>) => void;
  onLineDoubleClick: (id: string) => void;
  onHandlePointerDown: (id: string, which: EndName) => (e: PointerEvent<SVGElement>) => void;
}

/** The arrowheads on a line's ends, as it asks for them. */
function ArrowHeads({
  line,
  route,
  arrow,
  z,
}: {
  line: LineEnds;
  route: Point[];
  arrow: Connector['arrow'];
  z: number;
}) {
  return (
    <>
      {arrow !== 'none' && (
        <polygon className="connector-arrow" points={arrowHead(line.b, route[route.length - 2], ARROW / z)} />
      )}
      {arrow === 'both' && <polygon className="connector-arrow" points={arrowHead(line.a, route[1], ARROW / z)} />}
    </>
  );
}

/** A selected line's ends, which drag to attach it to something else. */
function EndHandles({ id, line, z, handlers }: { id: string; line: LineEnds; z: number; handlers: LineHandlers }) {
  return (['from', 'to'] as const).map((which) => {
    const at = which === 'from' ? line.a : line.b;
    return (
      <circle
        key={which}
        className="connector-handle"
        data-end={which}
        cx={at.x}
        cy={at.y}
        r={6 / z}
        onPointerDown={handlers.onHandlePointerDown(id, which)}
      />
    );
  });
}

/** One line. A line being drawn has no id yet, so nothing on it can be picked. */
export function ConnectorLine({
  connector: c,
  line,
  boxes,
  selected,
  z,
  handlers,
}: {
  connector: ShownLine;
  line: LineEnds;
  /** The elements its ends are on, outlined while it's selected. */
  boxes: EndBoxes;
  selected: boolean;
  z: number;
  handlers: LineHandlers;
}) {
  const id = c.id;
  const route = connectorRoute(line);
  const d = roundedPath(route);
  const middle = middleOf(route);
  return (
    <g className={`connector${selected ? ' is-selected' : ''}${id ? '' : ' is-draft'}`} data-connector={id}>
      <path d={d} className={`connector-line${c.dash ? ' is-dashed' : ''}`} />
      <ArrowHeads line={line} route={route} arrow={c.arrow ?? 'end'} z={z} />
      {id && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object picked by pointer; its actions are in the panel and on the keyboard
        <path
          d={d}
          className="connector-hit"
          onPointerDown={handlers.onLinePointerDown(id)}
          onDoubleClick={() => handlers.onLineDoubleClick(id)}
        />
      )}
      {c.label && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object picked by pointer; its actions are in the panel and on the keyboard
        <text
          className="connector-label"
          x={middle.x}
          y={middle.y}
          onPointerDown={id ? handlers.onLinePointerDown(id) : undefined}
          onDoubleClick={id ? () => handlers.onLineDoubleClick(id) : undefined}
        >
          {c.label}
        </text>
      )}
      {selected &&
        Object.entries(boxes).map(([which, b]) => (
          <rect
            key={which}
            className="connector-anchor"
            data-anchor={which}
            x={b.x}
            y={b.y}
            width={b.width}
            height={b.height}
          />
        ))}
      {id && selected && <EndHandles id={id} line={line} z={z} handlers={handlers} />}
    </g>
  );
}
