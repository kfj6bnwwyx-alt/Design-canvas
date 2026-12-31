import { type Board, type CanvasItem, NOTE_SIZE, sizeOf } from '../model/board.ts';
import { connectorRoute } from '../model/connectorRoute.ts';
import { connectorLine } from '../model/connectors.ts';
import { gapsOverScreens } from '../model/headingStand.ts';
import { headingBox, headingBoxAt } from '../model/headings.ts';
import { DOC_HEIGHT } from '../model/shapes.ts';
import { type Box, LABEL_SPACE, type Size } from '../model/viewport.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

/** What's selected on the canvas: an element inside a screen, a screen, a note, a heading, a document's card or a line. */
export type Selection =
  | {
      kind: 'element';
      frameId: string;
      el: ElementSnapshot;
      /** Picked on the screen's last-seen snapshot, not its live page: read, never edited (SPEC.md, "Last-seen snapshots"). */
      snapshot?: boolean;
    }
  | CanvasItem;

export type ElementSelection = Extract<Selection, { kind: 'element' }>;

export const isElement = (s: Selection | null): s is ElementSelection => s?.kind === 'element';

/** The screen a selection is on: the screen itself, or the one an element is in. */
export function frameOfSelection(s: Selection | null): string | null {
  if (s?.kind === 'frame') return s.id;
  return s?.kind === 'element' ? s.frameId : null;
}

type Sizes = Record<string, Size>;

function elementBox(selection: ElementSelection, board: Board): Box | null {
  const frame = board.frames.find((f) => f.id === selection.frameId);
  if (!frame) return null;
  const r = selection.el.rect;
  return { x: frame.x + r.x, y: frame.y + r.y, width: r.width, height: r.height };
}

/** A screen's page on the board, without the label over it. */
export function screenBox(id: string, board: Board, sizes: Sizes): Box | null {
  const f = board.frames.find((x) => x.id === id);
  return f ? { x: f.x, y: f.y, ...sizeOf(f, sizes) } : null;
}

function frameBox(id: string, board: Board, sizes: Sizes): Box | null {
  const s = screenBox(id, board, sizes);
  return s && { ...s, y: s.y - LABEL_SPACE, height: s.height + LABEL_SPACE };
}

/** The box around a line's whole route. */
function connectorBox(id: string, board: Board, sizes: Sizes): Box | null {
  const c = board.connectors.find((x) => x.id === id);
  const line = c && connectorLine(board, c, sizes, {});
  if (!line) return null;
  const route = connectorRoute(line);
  const xs = route.map((p) => p.x);
  const ys = route.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function noteBox(id: string, board: Board): Box | null {
  const n = board.notes.find((x) => x.id === id);
  return n ? { x: n.x, y: n.y, ...NOTE_SIZE } : null;
}

function headingSelectionBox(id: string, board: Board, z?: number): Box | null {
  const h = board.headings?.find((x) => x.id === id);
  if (!h) return null;
  return z === undefined ? headingBox(h) : headingBoxAt(h, z, gapsOverScreens([h], board.frames)[h.id]);
}

function docBox(id: string, board: Board): Box | null {
  const d = board.docs?.find((x) => x.id === id);
  return d ? { x: d.x, y: d.y, width: d.width, height: DOC_HEIGHT } : null;
}

/** Where the selection is on the board, for zooming to it. */
export function selectionBox(selection: Selection | null, board: Board, sizes: Sizes, z?: number): Box | null {
  if (!selection) return null;
  switch (selection.kind) {
    case 'element':
      return elementBox(selection, board);
    case 'frame':
      return frameBox(selection.id, board, sizes);
    case 'connector':
      return connectorBox(selection.id, board, sizes);
    case 'note':
      return noteBox(selection.id, board);
    case 'heading':
      return headingSelectionBox(selection.id, board, z);
    default:
      return docBox(selection.id, board);
  }
}

/** Whether the selection is still on the board as drawn, after hiding something. */
export function stillDrawn(selection: Selection | null, drawn: Board, sizes: Record<string, Size>): boolean {
  if (!selection || selection.kind === 'element') return true;
  if (selection.kind === 'note') return drawn.notes.some((n) => n.id === selection.id);
  if (selection.kind === 'doc') return !!drawn.docs?.some((d) => d.id === selection.id);
  if (selection.kind === 'heading') return !!drawn.headings?.some((h) => h.id === selection.id);
  if (selection.kind !== 'connector') return true;
  const line = drawn.connectors.find((c) => c.id === selection.id);
  return !!line && !!connectorLine(drawn, line, sizes, {});
}

/** The same for as long as the same thing is selected, however often it's measured again. */
export function selectionKey(s: Selection | null): string {
  if (!s) return '';
  return isElement(s) ? `${s.kind}:${s.frameId}:${s.el.id}` : `${s.kind}:${s.id}`;
}
