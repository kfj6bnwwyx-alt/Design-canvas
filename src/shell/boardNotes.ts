import type { BoardEnd, BoardNotes } from '../shared/boardNotes.ts';
import type { NamedThing } from '../shared/names.ts';
import { type Board, type ConnectorEnd, NOTE_SIZE, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { isAttached } from './connectors.ts';
import { markedText } from './notes.ts';
import { centerOf } from './shapes.ts';

/** The notes and lines as Claude reads them, with screens by the names people copy. A note hidden from AI stays out, with its lines. */
export function boardNotes(board: Board, names: NamedThing[], sizes: Record<string, Size>): BoardNotes {
  const screen = (id: string) => {
    const frame = board.frames.find((f) => f.id === id);
    if (!frame) return null;
    return { screen: names.find((n) => n.kind === 'screen' && n.frameId === id)?.name ?? frame.path, page: frame.path };
  };
  const end = (e: ConnectorEnd): BoardEnd => {
    if (!isAttached(e)) return { point: { x: e.x, y: e.y } };
    const side = e.side ? { side: e.side } : {};
    return { ...(screen(e.item) ?? { note: e.item }), ...side };
  };
  const hidden = new Set(board.notes.filter((n) => n.hiddenFromAI).map((n) => n.id));
  const touchesHidden = (e: ConnectorEnd) => isAttached(e) && hidden.has(e.item);
  return {
    notes: board.notes
      .filter((n) => !n.hiddenFromAI)
      .map((n) => {
        const c = centerOf({ x: n.x, y: n.y, ...NOTE_SIZE, angle: 0 });
        const under = board.frames.find((f) => {
          const size = sizeOf(f, sizes);
          return c.x >= f.x && c.x <= f.x + size.width && c.y >= f.y && c.y <= f.y + size.height;
        });
        const over = under && screen(under.id);
        return { id: n.id, text: markedText(n.runs), ...(over && { over }) };
      }),
    lines: board.connectors
      .filter((c) => !touchesHidden(c.from) && !touchesHidden(c.to))
      .map((c) => ({
        id: c.id,
        from: end(c.from),
        to: end(c.to),
        arrow: c.arrow,
        ...(c.label && { label: c.label }),
      })),
  };
}
