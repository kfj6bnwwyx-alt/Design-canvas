import type { ElementSnapshot } from '../shared/protocol.ts';
import { type Board, type CanvasItem, NOTE_SIZE, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { connectorRoute } from './connectorRoute.ts';
import { connectorLine } from './connectors.ts';
import { DOC_HEIGHT } from './shapes.ts';
import { type Box, LABEL_SPACE } from './viewport.ts';

/** What's selected on the canvas: an element inside a screen, a screen, a note, a document's card or a line. */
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

/** Where the selection is on the board, for zooming to it. */
export function selectionBox(selection: Selection | null, board: Board, sizes: Record<string, Size>): Box | null {
  if (!selection) return null;
  if (selection.kind === 'element') {
    const frame = board.frames.find((f) => f.id === selection.frameId);
    if (!frame) return null;
    const r = selection.el.rect;
    return { x: frame.x + r.x, y: frame.y + r.y, width: r.width, height: r.height };
  }
  if (selection.kind === 'frame') {
    const f = board.frames.find((x) => x.id === selection.id);
    if (!f) return null;
    const s = sizeOf(f, sizes);
    return { x: f.x, y: f.y - LABEL_SPACE, width: s.width, height: s.height + LABEL_SPACE };
  }
  if (selection.kind === 'connector') {
    const c = board.connectors.find((x) => x.id === selection.id);
    const line = c && connectorLine(board, c, sizes, {});
    if (!line) return null;
    const route = connectorRoute(line);
    const xs = route.map((p) => p.x);
    const ys = route.map((p) => p.y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  if (selection.kind === 'note') {
    const n = board.notes.find((x) => x.id === selection.id);
    return n ? { x: n.x, y: n.y, ...NOTE_SIZE } : null;
  }
  const d = board.docs?.find((x) => x.id === selection.id);
  return d ? { x: d.x, y: d.y, width: d.width, height: DOC_HEIGHT } : null;
}

/** Whether the selection is still on the board as drawn, after hiding something. */
export function stillDrawn(selection: Selection | null, drawn: Board, sizes: Record<string, Size>): boolean {
  if (!selection || selection.kind === 'element') return true;
  if (selection.kind === 'note') return drawn.notes.some((n) => n.id === selection.id);
  if (selection.kind === 'doc') return !!drawn.docs?.some((d) => d.id === selection.id);
  if (selection.kind !== 'connector') return true;
  const line = drawn.connectors.find((c) => c.id === selection.id);
  return !!line && !!connectorLine(drawn, line, sizes, {});
}
