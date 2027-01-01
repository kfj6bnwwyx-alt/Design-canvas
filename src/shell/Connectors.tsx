import { type ReactNode, useMemo, useSyncExternalStore } from 'react';
import { type Board, type Connector, type ConnectorEnd, SIDES, type Side } from '../model/board.ts';
import { connectorLine, isAttached } from '../model/connectors.ts';
import { type EndBoxes, type EndName, endBoxes, type PinRects } from '../model/lineEnds.ts';
import { type Heights, type Shape, shapeOf, sidePoint } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import { ConnectorLine, type LineHandlers, type ShownLine } from './ConnectorLine.tsx';
import { PartBoundary, unseen } from './PartBoundary.tsx';
import type { PinRectStore } from './pins.ts';
import { useShownBoard, useShownSizes } from './useItemDragView.ts';

export type { EndName };

interface Props extends LineHandlers {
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
function boxesOf(c: ShownLine, draft: Props['draft'], seen: EndBoxes): EndBoxes {
  if (!draft?.which || draft.id !== c.id) return seen;
  const other: EndName = draft.which === 'from' ? 'to' : 'from';
  const kept = draft.boxes?.[other] ?? seen[other];
  const held = draft.boxes?.[draft.which];
  return { ...(kept && { [other]: kept }), ...(held && { [draft.which]: held }) };
}

interface LineProps {
  connector: ShownLine;
  board: Board;
  sizes: Record<string, Size>;
  heights: Heights;
  rects: PinRects;
  draft: Props['draft'];
  selected: boolean;
  z: number;
  handlers: LineHandlers;
}

/** One line from where its ends are now; nothing when an end's thing is gone. */
function PlacedLine({ connector: c, board, sizes, heights, rects, draft, ...drawn }: LineProps) {
  const onBoard = board.connectors.find((x) => x.id === c.id);
  const boxes = boxesOf(c, draft, onBoard ? endBoxes(board, onBoard, sizes, rects) : {});
  const line = connectorLine(board, c, sizes, heights, boxes);
  return line && <ConnectorLine connector={c} line={line} boxes={boxes} {...drawn} />;
}

/** The thing on the board an end is on, if it's on one. */
function thingAt(board: Board, end: ConnectorEnd | undefined) {
  if (!end || !isAttached(end)) return undefined;
  const on = (item: { id: string }) => item.id === end.item;
  return board.frames.find(on) ?? board.notes.find(on) ?? board.docs?.find(on);
}

/**
 * A line that can't be drawn isn't there, and the rest of the board is. It's drawn again once it or what it joins has
 * changed on the board: not on each move of a drag, which would soon use up its tries.
 */
function LineBoundary({ id, board, children }: { id: string | undefined; board: Board; children: ReactNode }) {
  const line = board.connectors.find((c) => c.id === id);
  const from = thingAt(board, line?.from);
  const to = thingAt(board, line?.to);
  const key = useMemo(() => ({ line, from, to }), [line, from, to]);
  return (
    <PartBoundary name="Line" resetKey={key} wrap={unseen}>
      {children}
    </PartBoundary>
  );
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
  const shown: ShownLine[] = board.connectors.map((c) =>
    draft?.id === c.id ? { ...c, from: draft.from, to: draft.to } : c,
  );
  if (draft && !draft.id) shown.push(draft);
  const targetShape = target && shapeOf(board, target.item, sizes, heights);
  return (
    <svg className="connectors" aria-hidden="true">
      {shown.map((c) => (
        <LineBoundary key={c.id ?? 'draft'} id={c.id} board={saved}>
          <PlacedLine
            connector={c}
            board={board}
            sizes={sizes}
            heights={heights}
            rects={rects}
            draft={draft}
            selected={!!c.id && c.id === selectedId}
            z={z}
            handlers={handlers}
          />
        </LineBoundary>
      ))}
      {targetShape && <SidePorts shape={targetShape} on={target?.side} z={z} />}
    </svg>
  );
}
