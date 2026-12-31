import type { ReactNode } from 'react';
import { PartBoundary } from './PartBoundary.tsx';

/** What of a note, a heading or a document's card says where it is. */
interface Item {
  id: string;
  x: number;
  y: number;
}

const NAMES = { note: 'Note', heading: 'Heading', doc: 'Document card' };

/**
 * One card that can't be drawn says so where it was, and leaves the rest of the board: the screens' frames above all,
 * whose pages would load again. It can still be right-clicked and deleted. Drawn again as soon as the card changes.
 */
export function CardBoundary({ kind, item, children }: { kind: keyof typeof NAMES; item: Item; children: ReactNode }) {
  const atItsSpot = (words: ReactNode) => (
    <div className="part-card" data-canvas-item={`${kind}:${item.id}`} style={{ left: item.x, top: item.y }}>
      {words}
    </div>
  );
  return (
    <PartBoundary name={NAMES[kind]} resetKey={item} wrap={atItsSpot}>
      {children}
    </PartBoundary>
  );
}
