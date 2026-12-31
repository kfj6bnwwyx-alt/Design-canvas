import { type PointerEvent, useSyncExternalStore } from 'react';
import { type Board, type Connector, SIDES, type Side } from '../model/board.ts';
import { arrowHead, connectorRoute, middleOf, roundedPath } from '../model/connectorRoute.ts';
import { connectorLine, type LineEnds } from '../model/connectors.ts';
import { type EndBoxes, type EndName, endBoxes } from '../model/lineEnds.ts';
import { type Heights, type Point, type Shape, shapeOf, sidePoint } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import type { PinRectStore } from './pins.ts';
import { useShownBoard, useShownSizes } from './useItemDragView.ts';

export type { EndName };

interface Props {
  board: Board;
  sizes: Record<string, Size>;
  heights: Heights;
  /** Where each screen sees the elements lines end on: followed here, as pages scroll. */
  rects: PinRectStore;
  /** The zoom, to keep arrowheads and handles the same size on screen. */
  z: number;
  selectedId: string | null;
  /** A line being drawn or re-attached, in place of the saved one with its id. */
  draft: (Pick<Connector, 'from' | 'to'> & { id?: string; which?: EndName; boxes?: EndBoxes }) | null;
  /** The thing a dragged end is over, and the side it would attach to: its side points show. */
  target: { item: string; side?: Side } | null;
  onLinePointerDown: (id: string) => (e: PointerEvent<SVGElement>) => void;
  onLineDoubleClick: (id: string) => void;
  onHandlePointerDown: (id: string, which: EndName) => (e: PointerEvent<SVGElement>) => void;
}

const ARROW = 11;

type Shown = Connector | (Pick<Connector, 'from' | 'to'> & Partial<Connector>);
type LineHandlers = Pick<Props, 'onLinePointerDown' | 'onLineDoubleClick' | 'onHandlePointerDown'>;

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
function ConnectorLine({
  connector: c,
  line,
  boxes,
  selected,
  z,
  handlers,
}: {
  connector: Shown;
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

/** Where a dragged end could attach on the thing it's over. */
function SidePorts({ shape, on, z }: { shape: Shape; on: Side | undefined; z: number }) {
  return SIDES.map((side) => {
    const at = sidePoint(shape, side);
    return (
      <circle
        key={side}
        className={`connector-port${on === side ? ' is-on' : ''}`}
        data-side={side}
        cx={at.x}
        cy={at.y}
        r={(on === side ? 6 : 4) / z}
      />
    );
  });
}

/**
 * The boxes a line is drawn to: its saved ends' elements, but for a line being dragged, what the drag says. The end
 * in hand is on what it's over now or on nothing; the other keeps its saved element unless the drag placed it.
 */
function boxesOf(c: Shown, draft: Props['draft'], seen: EndBoxes): EndBoxes {
  if (!draft?.which || draft.id !== c.id) return seen;
  const other: EndName = draft.which === 'from' ? 'to' : 'from';
  const kept = draft.boxes?.[other] ?? seen[other];
  const held = draft.boxes?.[draft.which];
  return { ...(kept && { [other]: kept }), ...(held && { [draft.which]: held }) };
}

/** The board's connector lines, drawn in world px over the screens and under the notes. */
export function Connectors({
  board: saved,
  sizes: savedSizes,
  heights,
  z,
  selectedId,
  draft,
  target,
  ...props
}: Props) {
  const { rects: store, ...handlers } = props;
  const rects = useSyncExternalStore(store.subscribe, store.get);
  // Lines follow what's being dragged.
  const board = useShownBoard(saved);
  const sizes = useShownSizes(savedSizes);
  const shown: Shown[] = board.connectors.map((c) =>
    draft?.id === c.id ? { ...c, from: draft.from, to: draft.to } : c,
  );
  if (draft && !draft.id) shown.push(draft);
  const targetShape = target && shapeOf(board, target.item, sizes, heights);
  return (
    <svg className="connectors" aria-hidden="true">
      {shown.map((c) => {
        const saved = board.connectors.find((x) => x.id === c.id);
        const boxes = boxesOf(c, draft, saved ? endBoxes(board, saved, sizes, rects) : {});
        const line = connectorLine(board, c, sizes, heights, boxes);
        return (
          line && (
            <ConnectorLine
              key={c.id ?? 'draft'}
              connector={c}
              line={line}
              boxes={boxes}
              selected={!!c.id && c.id === selectedId}
              z={z}
              handlers={handlers}
            />
          )
        );
      })}
      {targetShape && <SidePorts shape={targetShape} on={target?.side} z={z} />}
    </svg>
  );
}
