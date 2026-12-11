import { type PointerEvent, type RefObject, useState } from 'react';
import { type Board, type Connector, type ConnectorEnd, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { canConnect, isAttached } from './connectors.ts';
import type { EndBoxes, EndName } from './lineEnds.ts';
import { trackPointer } from './pointerDrag.ts';
import { atEdge, ElementPointer, elementEndOn, type Pointing, type Spot } from './pointing.ts';
import { type Heights, itemAt, type Point, shapeOf, sideAt } from './shapes.ts';
import type { View } from './viewport.ts';

/** A line following the pointer: being drawn, or (with an id) having an end re-attached. */
export interface LinkDrag {
  id?: string;
  which: EndName;
  from: ConnectorEnd;
  to: ConnectorEnd;
  /** The elements the drag has put ends on, as outlines on the board: the line is drawn to them. */
  boxes: EndBoxes;
}

interface Options {
  viewport: RefObject<HTMLElement | null>;
  board: Board;
  sizes: Record<string, Size>;
  heights: Heights;
  view: View;
  /** The Connector tool is in hand. */
  connecting: boolean;
  canPan: boolean;
  /** Asking a screen what element an end is over. */
  pointing: Pointing;
  onSelectLine: (id: string) => void;
  onConnect: (from: ConnectorEnd, to: ConnectorEnd) => void;
  onReconnect: (id: string, patch: Partial<Connector>) => void;
}

/** How near a screen's edge (screen px) an end is let go to attach to the screen by that side, not to an element. */
const EDGE_REACH = 14;

type Press = { clientX: number; clientY: number; altKey: boolean };

/** Drawing a line with the Connector tool, and dragging a selected line's ends. */
export function useLinkDrag({ viewport, board, sizes, heights, view, connecting, canPan, pointing, ...on }: Options) {
  const [link, setLink] = useState<LinkDrag | null>(null);

  /** A screen position on the board, in world px. */
  const worldAt = (e: Press): Point => {
    const r = viewport.current?.getBoundingClientRect();
    return {
      x: Math.round((e.clientX - (r?.left ?? 0) - view.x) / view.z),
      y: Math.round((e.clientY - (r?.top ?? 0) - view.y) / view.z),
    };
  };

  /** The end of a line at a point, as things on the board go: attached to what's there, or free. */
  const endAt = (p: Point): ConnectorEnd => {
    const item = itemAt(board, p, sizes, heights);
    const shape = item && shapeOf(board, item, sizes, heights);
    if (!item || !shape) return p;
    const side = sideAt(shape, p);
    return side ? { item, side } : { item };
  };

  /**
   * Where in a screen's page an end points, when that's worth asking about: on a screen (not a note or card over it),
   * in from its edges, and without Alt, which keeps an end on the whole screen.
   */
  const spotAt = (p: Point, e: Press): Spot | null => {
    const item = itemAt(board, p, sizes, heights);
    const frame = board.frames.find((f) => f.id === item);
    const shape = frame && shapeOf(board, frame.id, sizes, heights);
    if (e.altKey || !frame || !shape || atEdge(shape, p, EDGE_REACH / view.z)) return null;
    return { frameId: frame.id, x: p.x - frame.x, y: p.y - frame.y };
  };

  /** Follow the pointer with one end of a line; `done` gets the line where it was let go. */
  const track = (e: PointerEvent<Element>, start: LinkDrag, done: (line: LinkDrag) => void) => {
    e.stopPropagation();
    e.preventDefault();
    const moving = start.which;
    let now = start;
    let at = worldAt(e);
    const show = (next: LinkDrag) => {
      now = next;
      setLink(next);
    };
    /** Put an end where the board alone says it is, or on the element a screen says is there. */
    const place = (which: EndName, p: Point, spot: Spot | null, element: Parameters<typeof elementEndOn>[2]) => {
      const frame = spot && board.frames.find((f) => f.id === spot.frameId);
      const found = frame ? elementEndOn(frame, sizeOf(frame, sizes), element) : null;
      const { [which]: _, ...others } = now.boxes;
      show({ ...now, [which]: found?.end ?? endAt(p), boxes: found ? { ...others, [which]: found.box } : others });
    };
    const pointer = new ElementPointer(pointing, (spot, element) => place(moving, at, spot, element));
    const follow = (ev: Press) => {
      at = worldAt(ev);
      const spot = spotAt(at, ev);
      pointer.point(spot);
      const end = now[moving];
      // Between a screen's answers the end stays on the element it had there, and doesn't flicker to the screen's side.
      const waiting = spot && now.boxes[moving] && isAttached(end) && end.item === spot.frameId;
      if (!waiting) place(moving, at, null, null);
    };
    // A new line's first end is where the press was: on an element there, once its screen has said so.
    const pressed = at;
    const first = start.id ? null : spotAt(pressed, e);
    const started = first ? pointing.at(first).then((element) => place('from', pressed, first, element)) : null;
    setLink(start);
    trackPointer(e, follow, (ev) => {
      const finish = () => {
        pointer.point(null);
        if (first) pointing.away(first.frameId);
        setLink(null);
        if (ev.type === 'pointerup' && canConnect(now.from, now.to)) done(now);
      };
      // Let go before a screen answered: the answer is waited for, so a quick drag still lands on the element.
      Promise.all([started, pointer.settled()]).then(finish, finish);
    });
  };

  // The Connector tool takes every press, wherever it lands, so a line can start on anything.
  const onConnectPress = (e: PointerEvent<HTMLElement>) => {
    if (!connecting || canPan || e.button !== 0) return;
    const at = endAt(worldAt(e));
    track(e, { which: 'to', from: at, to: at, boxes: {} }, (line) => on.onConnect(line.from, line.to));
  };

  const onLinePointerDown = (id: string) => (e: PointerEvent<SVGElement>) => {
    if (e.button !== 0 || canPan) return;
    e.stopPropagation();
    on.onSelectLine(id);
  };

  const onHandlePointerDown = (id: string, which: EndName) => (e: PointerEvent<SVGElement>) => {
    const c = board.connectors.find((x) => x.id === id);
    if (!c || e.button !== 0 || canPan) return;
    track(e, { id, which, from: c.from, to: c.to, boxes: {} }, (line) => on.onReconnect(id, { [which]: line[which] }));
  };

  const end = link?.[link.which];
  return {
    link,
    /** The end being dragged, when it's over something it would attach to. */
    over: end && isAttached(end) ? end : null,
    onConnectPress,
    onLinePointerDown,
    onHandlePointerDown,
  };
}
