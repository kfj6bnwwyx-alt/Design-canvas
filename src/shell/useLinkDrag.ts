import { type PointerEvent, type RefObject, useState } from 'react';
import type { Board, Connector, ConnectorEnd } from './board.ts';
import type { EndName } from './Connectors.tsx';
import type { Size } from './camera.ts';
import { canConnect, isAttached } from './connectors.ts';
import { trackPointer } from './pointerDrag.ts';
import { type Heights, itemAt, shapeOf, sideAt } from './shapes.ts';
import type { View } from './viewport.ts';

/** A line following the pointer: being drawn, or (with an id) having an end re-attached. */
export interface LinkDrag {
  id?: string;
  which: EndName;
  from: ConnectorEnd;
  to: ConnectorEnd;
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
  onSelectLine: (id: string) => void;
  onConnect: (from: ConnectorEnd, to: ConnectorEnd) => void;
  onReconnect: (id: string, patch: Partial<Connector>) => void;
}

/** Drawing a line with the Connector tool, and dragging a selected line's ends. */
export function useLinkDrag({ viewport, board, sizes, heights, view, connecting, canPan, ...on }: Options) {
  const [link, setLink] = useState<LinkDrag | null>(null);

  /** The end of a line at a screen position: attached to what's there, or free. */
  const endAt = (e: { clientX: number; clientY: number }): ConnectorEnd => {
    const r = viewport.current?.getBoundingClientRect();
    const p = {
      x: Math.round((e.clientX - (r?.left ?? 0) - view.x) / view.z),
      y: Math.round((e.clientY - (r?.top ?? 0) - view.y) / view.z),
    };
    const item = itemAt(board, p, sizes, heights);
    const shape = item && shapeOf(board, item, sizes, heights);
    if (!item || !shape) return p;
    const side = sideAt(shape, p);
    return side ? { item, side } : { item };
  };

  /** Follow the pointer with one end of a line; `done` gets the line where it was let go. */
  const track = (e: PointerEvent<Element>, start: LinkDrag, done: (line: LinkDrag) => void) => {
    e.stopPropagation();
    e.preventDefault();
    let now = start;
    setLink(start);
    trackPointer(
      e,
      (ev) => {
        now = { ...now, [start.which]: endAt(ev) };
        setLink(now);
      },
      (ev) => {
        setLink(null);
        if (ev.type === 'pointerup' && canConnect(now.from, now.to)) done(now);
      },
    );
  };

  // The Connector tool takes every press, wherever it lands, so a line can start on anything.
  const onConnectPress = (e: PointerEvent<HTMLElement>) => {
    if (!connecting || canPan || e.button !== 0) return;
    const at = endAt(e);
    track(e, { which: 'to', from: at, to: at }, (line) => on.onConnect(line.from, line.to));
  };

  const onLinePointerDown = (id: string) => (e: PointerEvent<SVGElement>) => {
    if (e.button !== 0 || canPan) return;
    e.stopPropagation();
    on.onSelectLine(id);
  };

  const onHandlePointerDown = (id: string, which: EndName) => (e: PointerEvent<SVGElement>) => {
    const c = board.connectors.find((x) => x.id === id);
    if (!c || e.button !== 0 || canPan) return;
    track(e, { id, which, from: c.from, to: c.to }, (line) => on.onReconnect(id, { [which]: line[which] }));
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
