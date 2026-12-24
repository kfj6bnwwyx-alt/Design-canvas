import { useSyncExternalStore } from 'react';
import { drawnLabel } from './drawnSize.ts';
import { screenDraw } from './screenDraw.ts';

/** The screen being drawn, on the board at its place: its size, or why it can't go there. */
export function DrawnGhost() {
  const pending = useSyncExternalStore(screenDraw.subscribe, screenDraw.pending);
  if (!pending) return null;
  const { x, y, width, height } = pending.drawn.box;
  const why = pending.phase === 'drawing' ? pending.why : null;
  return (
    <div className={`draw-ghost${why ? ' is-refused' : ''}`} style={{ left: x, top: y, width, height }}>
      <span className="draw-ghost-label">{why ?? drawnLabel(pending.drawn)}</span>
    </div>
  );
}
