import { useReducer } from 'react';
import { canMerge, keptNext, keptText, NOTHING_KEPT } from './keptBoard.ts';
import { useServerEvent } from './serverEvents.ts';

/** What to tell the person about a board file that couldn't be read while running, and how to dismiss it. */
export interface KeptNotice {
  text: string;
  dismiss: () => void;
  /** Put together the two sides of a board file left with merge markers; null when it isn't one. */
  merge: (() => void) | null;
}

/** Ask the server to merge the two sides of the marked file; it tells every tab the board changed. */
const mergeSides = () => {
  void fetch('/__canvas/api/board/merge-sides', { method: 'POST' }).catch(() => {});
};

/** Hear of a board file the canvas can't read (`keptBoard.ts`); every open tab hears, as for a board changed outside. */
export function useKeptBoard(enabled: boolean): KeptNotice | null {
  const [state, send] = useReducer(keptNext, NOTHING_KEPT);
  useServerEvent(
    'board-unreadable',
    (data) => {
      const said = data as { mergeable?: unknown; sides?: unknown; newer?: unknown } | null;
      const [mergeable, newer] = [said?.mergeable === true, said?.newer === true];
      send({ type: 'unreadable', mergeable, sides: said?.sides, newer });
    },
    enabled,
  );
  useServerEvent('board-readable', () => send({ type: 'readable' }), enabled);
  useServerEvent('board-kept', (data) => send({ type: 'kept', data }), enabled);
  useServerEvent('board-changed', () => send({ type: 'changed' }), enabled);
  const text = keptText(state);
  return text === null
    ? null
    : { text, dismiss: () => send({ type: 'dismiss' }), merge: canMerge(state) ? mergeSides : null };
}
