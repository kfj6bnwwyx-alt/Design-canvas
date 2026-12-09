import { useState } from 'react';
import { cameUpAt, closeMove, moveClosed, targetFor } from './appMoved.ts';

/** Said once the app is up somewhere other than `--target`, where the canvas is now showing it from. */
export function AppMovedNotice({ target, shownFrom, moveId }: { target: string; shownFrom: string; moveId: string }) {
  const [closed, setClosed] = useState(() => moveClosed(moveId));
  if (closed) return null;
  const close = () => {
    closeMove(moveId);
    setClosed(true);
  };
  return (
    <div className="app-down app-moved" role="status">
      <span>Your app came up {cameUpAt(target, shownFrom)}, so the canvas is showing it from there.</span>
      <button type="button" onClick={close}>
        OK
      </button>
      <span className="app-down-output">
        Next time, start the canvas with <code>--target {targetFor(target, shownFrom)}</code>, or have the app serve
        where <code>--target</code> says.
      </span>
    </div>
  );
}
