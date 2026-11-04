import type { PointerEvent } from 'react';
import { type Board, type Connector, SIDES, type Side } from './board.ts';
import type { Size } from './camera.ts';
import { arrowHead, connectorRoute, middleOf, roundedPath } from './connectorRoute.ts';
import { connectorLine } from './connectors.ts';
import { type Heights, shapeOf, sidePoint } from './shapes.ts';

/** Which end of a connector. */
export type EndName = 'from' | 'to';

interface Props {
  board: Board;
  sizes: Record<string, Size>;
  heights: Heights;
  /** The zoom, to keep arrowheads and handles the same size on screen. */
  z: number;
  selectedId: string | null;
  /** A line being drawn or re-attached, in place of the saved one with its id. */
  draft: (Pick<Connector, 'from' | 'to'> & { id?: string }) | null;
  /** The thing a dragged end is over, and the side it would attach to: its side points show. */
  target: { item: string; side?: Side } | null;
  onLinePointerDown: (id: string) => (e: PointerEvent<SVGElement>) => void;
  onLineDoubleClick: (id: string) => void;
  onHandlePointerDown: (id: string, which: EndName) => (e: PointerEvent<SVGElement>) => void;
}

const ARROW = 11;

/** The board's connector lines, drawn in world px over the screens and under the notes. */
export function Connectors({ board, sizes, heights, z, selectedId, draft, target, ...handlers }: Props) {
  const shown: (Connector | (Pick<Connector, 'from' | 'to'> & Partial<Connector>))[] = board.connectors.map((c) =>
    draft?.id === c.id ? { ...c, from: draft.from, to: draft.to } : c,
  );
  if (draft && !draft.id) shown.push(draft);
  const targetShape = target && shapeOf(board, target.item, sizes, heights);
  return (
    <svg className="connectors" aria-hidden="true">
      {shown.map((c) => {
        const line = connectorLine(board, c, sizes, heights);
        if (!line) return null;
        const { a, b } = line;
        const id = c.id;
        const selected = !!id && id === selectedId;
        const arrow = c.arrow ?? 'end';
        const route = connectorRoute(line);
        const d = roundedPath(route);
        const middle = middleOf(route);
        return (
          <g
            key={id ?? 'draft'}
            className={`connector${selected ? ' is-selected' : ''}${id ? '' : ' is-draft'}`}
            data-connector={id}
          >
            <path d={d} className={`connector-line${c.dash ? ' is-dashed' : ''}`} />
            {arrow !== 'none' && (
              <polygon className="connector-arrow" points={arrowHead(b, route[route.length - 2], ARROW / z)} />
            )}
            {arrow === 'both' && <polygon className="connector-arrow" points={arrowHead(a, route[1], ARROW / z)} />}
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
            {id &&
              selected &&
              (['from', 'to'] as const).map((which) => {
                const at = which === 'from' ? a : b;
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
              })}
          </g>
        );
      })}
      {targetShape &&
        SIDES.map((side) => {
          const at = sidePoint(targetShape, side);
          return (
            <circle
              key={side}
              className={`connector-port${target?.side === side ? ' is-on' : ''}`}
              data-side={side}
              cx={at.x}
              cy={at.y}
              r={(target?.side === side ? 6 : 4) / z}
            />
          );
        })}
    </svg>
  );
}
